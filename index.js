import { homedir } from 'node:os'
import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { fold } from './fold.js'
import { audit } from './audit.js'
import { createReviews } from './review.js'

export const name = 'dsh-session-report'
export const Config = z.object({ uiLanguage: z.union(['auto', 'zh', 'en']).default('auto').volatile() })
export const inject = ['connection', 'sessionQuery']
const errors = new Set([
  'PREVIEW_EXPIRED',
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
])
const reply = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const valid = (value) =>
  typeof value === 'string' && value.length > 0 && value.length <= 512 && !/\p{Cc}/u.test(value)

// Keep inherited prompts for context estimation, but never export inherited dialogue to a review.
async function snapshot(query, sessionId, signal, preview) {
  const observation = await query.observeSession(sessionId, { projectionMode: 'none', signal })
  try {
    const { events, header, inheritedEventCount, source } = observation
    if (header.id !== sessionId) throw new Error('Identity mismatch')
    const own = events.slice(inheritedEventCount)
    const now = source === 'live' ? Date.now() : (own.at(-1)?.time ?? header.createdAt)
    const facts = fold(events, now)
    const evidence = audit(own)
    const goals = new Map()
    for (const { type, data } of own) {
      if (type === 'goal/change' && data.goal?.id) goals.set(data.goal.id, data.operation)
    }
    facts.goals = goals.size
    facts.completed = [...goals.values()].filter((op) => op === 'complete').length
    if (preview) return await preview(own, facts, evidence)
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

export function route(query, reviews) {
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
    const { sessionId, action, id, provider, model, locale } = input ?? {}
    if (!valid(sessionId) || /[/\\]|^\.{1,2}$/.test(sessionId)) return reply({ error: 'BAD_REQUEST' }, 400)
    const signal = request.signal
    try {
      switch (action) {
        case 'overview':
          return reply(await snapshot(query, sessionId, signal))
        case 'children':
          return reply(await children(query, sessionId, signal))
        case 'history':
          return reply(await reviews.history(sessionId))
        case 'models':
          return reply(await reviews.models())
        case 'preview':
          return reply(
            await snapshot(query, sessionId, signal, (events, facts, evidence) =>
              reviews.preview(sessionId, events, facts, evidence, locale === 'zh' ? 'zh' : 'en'),
            ),
          )
        case 'run':
          if ([id, provider, model].every(valid)) return reply(await reviews.run(sessionId, id, provider, model))
      }
      return reply({ error: 'BAD_REQUEST' }, 400)
    } catch (error) {
      return reply({ error: errors.has(error?.code) ? error.code : 'UNAVAILABLE' }, 503)
    }
  }
}

export function apply(ctx) {
  const root = process.env.DSH_PROFILE_DIR || process.env.DSH_HOME || join(homedir(), '.dsh')
  // Keep the original data key so installed 0.1.0 histories remain readable.
  const reviews = createReviews(ctx, join(root, 'data', 'dsh-session-lifecycle', 'reviews'))
  ctx.effect(() => () => reviews.dispose())
  // DSH's exact Fetch routes require the authenticated owner, unlike shared RPC.
  ctx.effect(() =>
    ctx.connection.fetch.register({
      path: '/api/dsh-session-report',
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: route(ctx.sessionQuery, reviews),
    }),
  )
}
