import { createHash } from 'node:crypto'
import { mkdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { briefingPrompt, parseBriefing } from './briefing.js'
import { request } from './review.js'

const digest = (value) => createHash('sha256').update(value).digest('hex')
const clip = (text, max) =>
  text.length <= max ? text : text.slice(0, max / 2) + ' … ' + text.slice(-max / 2)
const visible = (message) =>
  (message?.content ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim()

// Each fingerprint covers only this turn. Keep it compatible with 0.2 archives.
export function completedTurns(events, inherited = 0, onlyEnd) {
  const turns = []
  let current, route
  if (onlyEnd !== undefined) {
    // Don't extract dialogue from the entire history on each live completion.
    const start = events.findLastIndex((e) => e.type === 'turn/start')
    if (start < inherited) return []
    for (let i = start - 1; i >= inherited; i--) {
      const { type, data } = events[i]
      if (type === 'request/context') {
        route = data
        break
      }
      if (type === 'request/header') {
        route = data.header?.config
        break
      }
    }
    inherited = start
  }
  for (let i = inherited; i < events.length; i++) {
    const { type, data, surfaceOp, seq, time } = events[i]
    if (surfaceOp?.op === 'replace') continue
    if (type === 'request/header') route = data.header?.config
    if (type === 'request/context') route = data
    if (type === 'turn/start') current = { turn: data.turn, start: seq, users: '', replies: '', tools: [] }
    if (!current) continue
    if (type === 'user/message' && data.source?.kind === 'user')
      current.users = clip((current.users + '\n' + visible(data)).trim(), 3000)
    if (type === 'assistant/message')
      current.replies = clip((current.replies + '\n' + visible(data.message)).trim(), 5000)
    if (type === 'tool/call' && current.tools.length < 60) current.tools.push(String(data.name).slice(0, 100))
    if (type !== 'turn/end' || data.turn !== current.turn) continue
    if (onlyEnd === undefined || seq === onlyEnd) {
      const evidence = JSON.stringify({ ...current, outcome: data.reason?.kind })
      turns.push({
        id: digest(JSON.stringify([seq, time, evidence])),
        turn: data.turn,
        time,
        evidence,
        provider: route?.provider,
        model: route?.model,
      })
    }
    current = undefined
  }
  return turns
}

function selection(setting, item) {
  if (setting === 'follow') return [item.provider, item.model]
  try {
    const value = JSON.parse(setting)
    if (Array.isArray(value) && value.length === 2 && value.every((x) => typeof x === 'string')) return value
  } catch {}
  return []
}

export function createSummaries(ctx, root, setting) {
  let db,
    tail = Promise.resolve()
  const pending = new Set()
  const unload = new AbortController()

  function archive() {
    if (unload.signal.aborted) throw new Error('disposed')
    if (!db) {
      mkdirSync(root, { recursive: true, mode: 0o700 })
      const file = join(root, 'summaries.sqlite')
      if (!lstatSync(root).isDirectory() || lstatSync(file, { throwIfNoEntry: false })?.isFile() === false)
        throw new Error('Invalid archive')
      const next = new DatabaseSync(file)
      next.exec(`CREATE TABLE IF NOT EXISTS summaries(
        session TEXT, id TEXT, provider TEXT, model TEXT, summary TEXT, error TEXT, saved INTEGER,
        PRIMARY KEY(session, id));
        CREATE TABLE IF NOT EXISTS briefings(
        session TEXT, id TEXT, provider TEXT, model TEXT, report TEXT, error TEXT, saved INTEGER,
        PRIMARY KEY(session, id))`)
      db = next
    }
    return db
  }

  function records(session) {
    return archive()
      .prepare('SELECT id, provider, model, report, error, saved FROM briefings WHERE session=?')
      .all(session)
  }

  async function generate(session, item, configured, previous, first, parent) {
    if (unload.signal.aborted || setting() !== configured) return
    // Fetch after earlier queued work settles, including a manual retry.
    const prior =
      parent &&
      archive().prepare('SELECT report FROM briefings WHERE session=? AND id=?').get(session, parent)?.report
    if (parent && !prior) return
    const [provider, model] = selection(configured, item)
    // Claim the turn before sending. Interrupted requests have unknown billing
    // status and must not be replayed automatically on restart.
    const claimed = previous
      ? archive()
          .prepare(
            "UPDATE briefings SET error='REVIEW_UNKNOWN', provider=?, model=?, saved=? WHERE session=? AND id=? AND error=? AND saved=?",
          )
          .run(provider ?? null, model ?? null, Date.now(), session, item.id, previous.error, previous.saved)
      : archive()
          .prepare("INSERT OR IGNORE INTO briefings VALUES (?, ?, ?, ?, NULL, 'REVIEW_UNKNOWN', ?)")
          .run(session, item.id, provider ?? null, model ?? null, Date.now())
    if (!claimed.changes) return
    let report = null,
      error = null
    const signal = AbortSignal.any([unload.signal, AbortSignal.timeout(120000)])
    try {
      const llm = ctx.get('llm')
      if (!provider || !model || !llm) error = 'MODEL_UNAVAILABLE'
      else {
        const cancel = new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
        )
        const prompt = briefingPrompt(first, prior, item)
        const raw = await Promise.race([request(llm, provider, model, prompt, signal), cancel])
        report = JSON.stringify(parseBriefing(raw, first, item.turn))
      }
    } catch (e) {
      error = signal.aborted
        ? 'REVIEW_TIMEOUT'
        : /^REVIEW_[A-Z_]+$|^INVALID_REVIEW$/.test(e?.code)
          ? e.code
          : 'REVIEW_FAILED'
    }
    if (unload.signal.aborted) return
    archive()
      .prepare('INSERT OR REPLACE INTO briefings VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(session, item.id, provider ?? null, model ?? null, report, error, Date.now())
  }

  // Key a snapshot by its entire prefix. Editing an earlier turn invalidates
  // dependent snapshots, but a refresh or a model switch does not.
  function schedule(sessionId, turns, retry) {
    const session = digest(sessionId)
    const saved = new Map(records(session).map((row) => [row.id, row]))
    const old = archive().prepare('SELECT summary, error FROM summaries WHERE session=? AND id=?')
    const legacy = []
    let chain = ''
    const jobs = turns.map((item) => {
      const { summary, error: legacyError } = old.get(session, item.id) ?? {}
      if (summary) legacy.push({ turn: item.turn, time: item.time, summary })
      chain = chain ? digest(chain + item.id) : item.id
      return { ...item, id: chain, summary, legacyError }
    })
    // Bootstrap a contiguous 0.2 prefix once. Do not manufacture historical
    // snapshots from a report which has already seen their future.
    let prefix = 0
    for (const job of jobs) {
      if (!job.summary) break
      prefix++
      if (saved.has(job.id) || pending.has(session + job.id)) break
    }
    if (prefix) {
      const seed = jobs.splice(0, prefix - 1)
      jobs[0].seed = [...seed, jobs[0]].map(({ turn, summary }) => ({ turn, summary }))
    }
    const configured = setting()
    let blocked = false
    const rows = jobs.map((item, i) => {
      const { id, turn, time } = item
      // Respect failed and interrupted 0.2 requests: do not automatically
      // send those turns again on upgrade.
      const existing = saved.get(id)
      const record = existing ?? (item.legacyError ? { error: item.legacyError } : undefined)
      const key = session + id
      if (
        !blocked &&
        configured !== 'off' &&
        !pending.has(key) &&
        (!record || (record.error && retry === id))
      ) {
        pending.add(key)
        const parent = jobs[i - 1]?.id
        tail = tail
          .then(() => generate(session, item, configured, existing, turns[0].turn, parent))
          .catch(() => console.warn('[dsh-session-report] Failed to save briefing'))
          .finally(() => pending.delete(key))
      }
      if (record?.error && !pending.has(key)) blocked = true
      return { id, turn, time, ...record, pending: pending.has(key) }
    })
    return { rows, legacy, disabled: configured === 'off' }
  }

  return {
    schedule,
    progress(sessionId) {
      const session = digest(sessionId)
      return {
        records: records(session),
        pending: [...pending].filter((k) => k.startsWith(session)).map((k) => k.slice(session.length)),
      }
    },
    async onEnd(session, event) {
      if (setting() === 'off') return
      const events = session.readEvents
        ? await session.readEvents(0, event.seq + 1)
        : session.snapshotEvents(0, event.seq + 1)
      if (unload.signal.aborted) return
      const turns = completedTurns(events, session.inheritedEventCount)
      if (turns.length) schedule(session.id, turns)
    },
    idle: () => tail,
    dispose() {
      if (!unload.signal.aborted) {
        unload.abort()
        db?.close()
      }
    },
  }
}
