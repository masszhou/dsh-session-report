import { createHash } from 'node:crypto'
import { mkdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { briefingPrompt, parseBriefing, turnSignals } from './briefing.js'
import { usageCounts } from './fold.js'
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
  let current, route, startIndex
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
    if (type === 'turn/start') {
      startIndex = i
      current = { turn: data.turn, start: seq, users: '', replies: '', tools: [] }
    }
    if (!current) continue
    if (type === 'user/message' && data.source?.kind === 'user')
      current.users = clip((current.users + '\n' + visible(data)).trim(), 3000)
    if (type === 'assistant/message')
      current.replies = clip((current.replies + '\n' + visible(data.message)).trim(), 5000)
    if (type === 'tool/call' && current.tools.length < 60) current.tools.push(String(data.name).slice(0, 100))
    if (type !== 'turn/end' || data.turn !== current.turn) continue
    if (onlyEnd === undefined || seq === onlyEnd) {
      const evidence = JSON.stringify({ ...current, outcome: data.reason?.kind })
      const begin = startIndex
      turns.push({
        collect: () => turnSignals(events.slice(begin, i + 1)),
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
        PRIMARY KEY(session, id));
        CREATE TABLE IF NOT EXISTS briefing_calls(
        session TEXT NOT NULL, id TEXT NOT NULL, tokens INTEGER);
        CREATE INDEX IF NOT EXISTS calls_by_session ON briefing_calls(session, id)`)
      db = next
    }
    return db
  }

  // Keep attempts independent of snapshots: a retry or edit must not erase usage.
  function meter(session, id) {
    const { lastInsertRowid } = archive()
      .prepare('INSERT INTO briefing_calls(session,id) VALUES (?,?)')
      .run(session, id)
    return (usage) => {
      if (unload.signal.aborted) return
      const sample = usageCounts(usage)
      const total = usage?.totalTokens
      const tokens = Number.isSafeInteger(total) && total >= 0
        ? total
        : sample ? sample.input + sample.output : null
      // DSH usage chunks are snapshots, not deltas.
      archive().prepare('UPDATE briefing_calls SET tokens=? WHERE rowid=?').run(tokens, lastInsertRowid)
    }
  }

  function usage(session) {
    return archive().prepare(`SELECT SUM(tokens) AS tokens, COUNT(*) AS calls, COUNT(tokens) AS reported,
      (SELECT COUNT(*) FROM briefings b WHERE b.session=? AND b.report IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM briefing_calls c WHERE c.session=b.session AND c.id=b.id)) AS unmetered
      FROM briefing_calls WHERE session=?`).get(session, session)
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
        const raw = await Promise.race([
          request(llm, provider, model, prompt, signal, () => meter(session, item.id)),
          cancel,
        ])
        const parsed = parseBriefing(raw, first, item.turn, item.signals?.metrics)
        if (item.seed) delete parsed.lessons
        report = JSON.stringify(parsed)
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
    const first = turns[0]?.turn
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
        // Avoid retaining the event log while requests wait in the serial queue.
        const { collect, ...work } = item
        if (!item.seed) work.signals = collect?.()
        pending.add(key)
        const parent = jobs[i - 1]?.id
        tail = tail
          .then(() => generate(session, work, configured, existing, first, parent))
          .catch(() => console.warn('[dsh-session-report] Failed to save briefing'))
          .finally(() => pending.delete(key))
      }
      if (record?.error && !pending.has(key)) blocked = true
      return { id, turn, time, ...record, pending: pending.has(key) }
    })
    return { rows, legacy, usage: usage(session), disabled: configured === 'off' }
  }

  return {
    schedule,
    progress(sessionId) {
      const session = digest(sessionId)
      return {
        records: records(session),
        usage: usage(session),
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
