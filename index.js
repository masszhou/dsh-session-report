import { homedir } from 'node:os'
import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { fold } from './fold.js'
import { audit } from './audit.js'
import { models, readHistory } from './review.js'
import { completedTurns, createSummaries } from './summaries.js'

export const name = 'dsh-session-report'
export const Config = z.object({
  summaryModel: z.string().default('follow').volatile(),
  uiLanguage: z.union(['auto', 'zh', 'en']).default('auto').volatile(),
})
export const inject = ['connection', 'sessionQuery']
const errors = new Set([
  'MODEL_UNAVAILABLE',
  'REVIEW_FAILED',
  'REVIEW_EFFORT',
  'REVIEW_AUTH',
  'REVIEW_RATE_LIMIT',
  'REVIEW_TIMEOUT',
  'REVIEW_REJECTED',
  'REVIEW_PROVIDER',
  'REVIEW_TRUNCATED',
  'INVALID_REVIEW',
  'STORAGE_FAILED',
  'STALE_UPDATE',
])
const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const valid = (value) =>
  typeof value === 'string' && value.length > 0 && value.length <= 512 && !/\p{Cc}/u.test(value)

// Keep inherited prompts for context estimation, but exclude inherited dialogue from summaries.
async function snapshot(query, sessionId, signal, collect) {
  const observation = await query.observeSession(sessionId, { projectionMode: 'none', signal })
  try {
    const { events, header, inheritedEventCount, source } = observation
    if (header.id !== sessionId) throw new Error('Identity mismatch')
    const own = events.slice(inheritedEventCount)
    if (collect) return collect(own)
    const now = source === 'live' ? Date.now() : (own.at(-1)?.time ?? header.createdAt)
    const facts = fold(events, now)
    const evidence = audit(own)
    const goals = new Map()
    for (const { type, data } of own) {
      if (type === 'goal/change' && data.goal?.id) goals.set(data.goal.id, data.operation)
    }
    facts.goals = goals.size
    facts.completed = [...goals.values()].filter((op) => op === 'complete').length
    return { facts, evidence, captured: Date.now(), inherited: inheritedEventCount > 0 }
  } finally {
    observation[Symbol.dispose]()
  }
}

// Follow only delegation edges. Ordinary user forks are independent sessions.
async function children(query, sessionId, signal) {
  const { descendants } = await query.traceSession(sessionId, signal)
  const rows = []
  async function visit(nodes, parent, depth) {
    for (const node of nodes) {
      signal.throwIfAborted()
      const { id, origin, parentSession } = node.session.header
      if (origin !== 'subagent' || parentSession !== parent) continue
      const row = { id, depth }
      try {
        const { facts, evidence } = await snapshot(query, id, signal)
        const { turns: _turns, timeline: _timeline, ...summary } = facts
        rows.push({ ...row, facts: summary, evidence })
      } catch {
        signal.throwIfAborted()
        rows.push({ ...row, unavailable: true })
      }
      await visit(node.descendants, id, depth + 1)
    }
  }
  await visit(descendants, sessionId, 1)
  return rows
}

export function route(query, summaries, ctx, legacy) {
  return async (request) => {
    if (
      request.method !== 'POST' ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json' ||
      request.headers.get('x-session-report') !== '1'
    )
      return reply({ error: 'BAD_REQUEST' }, 400)
    const body = await request.text()
    if (body.length > 4096) return reply({ error: 'BAD_REQUEST' }, 413)
    let input
    try {
      input = JSON.parse(body)
    } catch {
      return reply({ error: 'BAD_REQUEST' }, 400)
    }
    const { sessionId, action, id } = input ?? {}
    try {
      if (action === 'models') return reply(await models(ctx.get('llm')))
      if (!valid(sessionId) || /[/\\]|^\.{1,2}$/.test(sessionId)) return reply({ error: 'BAD_REQUEST' }, 400)
      const signal = request.signal
      switch (action) {
        case 'overview':
          return reply(await snapshot(query, sessionId, signal))
        case 'children':
          return reply(await children(query, sessionId, signal))
        case 'history':
          return reply(await readHistory(legacy, sessionId))
        case 'progress':
          return reply(summaries.progress(sessionId))
        case 'updateBriefing':
          if (!/^[a-f0-9]{64}$/.test(input.key ?? '')) return reply({ error: 'BAD_REQUEST' }, 400)
          return reply(
            await snapshot(query, sessionId, signal, (events) =>
              summaries.update(sessionId, completedTurns(events), input.key),
            ),
          )
        case 'summaries':
          return reply(
            await snapshot(query, sessionId, signal, (events) =>
              summaries.schedule(sessionId, completedTurns(events), id),
            ),
          )
      }
      return reply({ error: 'BAD_REQUEST' }, 400)
    } catch (error) {
      return reply({ error: errors.has(error?.code) ? error.code : 'UNAVAILABLE' }, 503)
    }
  }
}

export function apply(ctx, config = {}) {
  const root = process.env.DSH_PROFILE_DIR || process.env.DSH_HOME || join(homedir(), '.dsh')
  const dir = join(root, 'data', 'dsh-session-lifecycle')
  const summaries = createSummaries(ctx, dir, () => config.summaryModel?.get() ?? 'follow')
  ctx.effect(() => () => summaries.dispose())
  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/end') {
      void summaries
        .onEnd(session, event)
        .catch(() => console.warn('[dsh-session-report] Failed to archive turn'))
    }
  })
  // DSH's exact Fetch routes require the authenticated owner, unlike shared RPC.
  ctx.effect(() =>
    ctx.connection.fetch.register({
      path: '/api/dsh-session-report',
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: route(ctx.sessionQuery, summaries, ctx, join(dir, 'reviews')),
    }),
  )
}
