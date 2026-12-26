import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, route } from '../index.js'

const endpoint = 'https://localhost/api/dsh-session-report'
const headers = { 'content-type': 'application/json', 'x-session-report': '1' }
function call(handler, action, fields = {}, custom = headers) {
  return handler(
    new Request(endpoint, {
      method: 'POST',
      headers: custom,
      body: JSON.stringify({ sessionId: 'root', action, ...fields }),
    }),
  )
}
function session(id, onRelease = () => {}) {
  const events = []
  const add = (type, data) => events.push({ type, seq: events.length, time: events.length * 10 + 100, data })
  const user = (text) =>
    add('user/message', { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
  add('turn/start', { turn: 1 })
  user('inherited secret')
  add('turn/end', { turn: 1, reason: { kind: 'completed' } })
  add('session/end-seed', { inherited: true })
  add('turn/start', { turn: 2 })
  user('Own question')
  add('goal/change', { operation: 'create', goal: { id: 'initial' } })
  add('goal/change', { operation: 'complete', goal: { id: 'initial' } })
  add('assistant/message', {
    turn: 2,
    step: 1,
    usage: { inputTokens: 10, cacheReadTokens: 5, outputTokens: 3 },
    message: {
      content: [
        { type: 'text', text: 'Hi' },
        { type: 'reasoning', text: 'private reasoning' },
      ],
    },
  })
  add('tool/call', {
    turn: 2,
    name: 'web_fetch',
    arguments: JSON.stringify({ url: 'https://me:password@example.org/docs?token=leak' }),
    callId: '1',
  })
  add('tool/result', {
    turn: 2,
    message: { toolCallId: '1', isError: true, content: [{ type: 'text', text: 'hidden result' }] },
  })
  add('turn/end', { turn: 2, reason: { kind: 'completed' } })
  return {
    header: { id, createdAt: 100 },
    events,
    inheritedEventCount: 3,
    source: 'prepared',
    [Symbol.dispose]: onRelease,
  }
}

test('route registration and disposal follow plugin scope, without agent tools', async () => {
  const cleanup = []
  let current
  apply({
    on: (name) => assert.equal(name, 'session/event'),
    effect: (fn) => cleanup.push(fn()),
    connection: {
      fetch: {
        register: (r) => {
          current = r
          return () => {
            current = null
          }
        },
      },
    },
    sessionQuery: { observeSession: async (id) => session(id) },
  })
  assert.deepEqual(current.methods, ['POST'])
  assert.equal(current.path, new URL(endpoint).pathname)
  const response = await call(current.fetch, 'overview')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const data = await response.json()
  assert.equal(data.facts.turns.length, 1)
  assert.equal(data.facts.completed, 1)
  assert.equal(data.facts.goals, 1)
  assert.equal(data.facts.input, 15)
  assert.equal(data.facts.latestInput, 15)
  assert.equal(data.facts.uncached, 10)
  assert.equal(data.facts.turns[0].monitor.first, 15)
  assert.equal(data.facts.turns[0].monitor.perStep, 5)
  assert.equal(data.facts.turns[0].peakInput, 15)
  assert.equal(data.facts.turns[0].cacheRead, 5)
  assert.equal(data.evidence.failures.length, 1)
  assert.equal(data.evidence.network[0].status, 'failed')
  assert.doesNotMatch(JSON.stringify(data), /private reasoning|Own question|inherited secret/)
  for (const dispose of cleanup.reverse()) await dispose()
  assert.equal(current, null)
})

test('rc.4 preset selection before the first turn stays out of metrics and review excerpts', async () => {
  const events = [
    { type: 'agent-preset/selected', data: { agentPreset: 'private-preset' } },
    { type: 'turn/start', data: { turn: 1 } },
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Task' }] } },
    { type: 'step/start', data: { turn: 1, step: 1 } },
    {
      type: 'assistant/message',
      data: {
        turn: 1,
        step: 1,
        stream: [],
        message: { role: 'assistant', content: [{ type: 'text', text: 'Done' }] },
        usage: { inputTokens: 18, cacheReadTokens: 3, cacheWriteTokens: 1, outputTokens: 7 },
      },
    },
    { type: 'step/end', data: { turn: 1, step: 1 } },
    { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
  ].map((event, seq) => ({ ...event, seq, time: seq * 100 }))
  let released = 0
  const reviews = { schedule: (_, turns) => turns, dispose() {} }
  const handler = route(
    {
      async observeSession(id, { projectionMode, signal }) {
        assert.equal(projectionMode, 'none')
        signal.throwIfAborted()
        return {
          events,
          header: { id, createdAt: 0 },
          inheritedEventCount: 0,
          source: 'prepared',
          [Symbol.dispose]() {
            released++
          },
        }
      },
    },
    reviews,
  )
  try {
    const { facts } = await (await call(handler, 'overview')).json()
    assert.deepEqual(
      [facts.turns.length, facts.activeMs, facts.steps, facts.input, facts.output],
      [1, 500, 1, 22, 7],
    )
    const [{ evidence: text }] = await (await call(handler, 'summaries')).json()
    assert.match(text, /Done/)
    assert.doesNotMatch(text, /private-preset/)
    assert.equal(released, 2)
  } finally {
    reviews.dispose()
  }
})

test('children skip ordinary forks, isolate missing children and release each lease', async () => {
  const node = (id, parentSession, descendants = [], origin = 'subagent') => ({
    session: { header: { id, parentSession, origin } },
    descendants,
  })
  const seen = [],
    released = []
  const handler = route({
    traceSession: async () => ({
      descendants: [
        node('direct', 'root', [node('nested', 'direct')]),
        node('fork', 'root', [], null),
        node('side', 'root', [], 'side'),
        node('rewind', 'root', [], 'rewind'),
        node('unrelated', 'other'),
        node('missing', 'root'),
      ],
    }),
    observeSession: async (id) => {
      seen.push(id)
      if (id === 'missing') throw new Error('private')
      return session(id, () => released.push(id))
    },
  })
  const rows = await (await call(handler, 'children')).json()
  assert.deepEqual(seen, ['direct', 'nested', 'missing'])
  assert.deepEqual(released, ['direct', 'nested'])
  assert.equal(rows[1].depth, 2)
  assert.equal(rows[2].unavailable, true)
  assert.equal(rows[0].facts.tools, 1)
})

test('summary endpoint excludes inherited dialogue and releases before dispatch', async () => {
  let released = 0
  const handler = route(
    { observeSession: async (id) => session(id, () => released++) },
    { schedule: (_, items) => items },
  )
  const [item] = await (await call(handler, 'summaries')).json()
  assert.match(item.evidence, /Own question/)
  assert.doesNotMatch(item.evidence, /inherited secret|hidden result|private reasoning|password|leak/)
  assert.equal(released, 1)
  assert.equal((await call(handler, 'run')).status, 400)
})

test('reject malformed or cross-origin simple posts and mask handler errors', async () => {
  let released = 0
  const handler = route({ observeSession: async () => session('different', () => released++) })
  assert.equal((await call(handler, 'overview', {}, {})).status, 400)
  assert.equal((await call(handler, 'overview', { sessionId: '../name' })).status, 400)
  assert.equal((await call(handler, 'overview', { extra: 'x'.repeat(5000) })).status, 413)
  assert.equal((await call(handler, 'unknown')).status, 400)
  assert.deepEqual(await (await call(handler, 'overview')).json(), { error: 'UNAVAILABLE' })
  assert.equal(released, 1)
})

test('review HTTP failure response contains only known error categories', async () => {
  for (const code of [
    'REVIEW_EFFORT',
    'REVIEW_TIMEOUT',
    'REVIEW_AUTH',
    'REVIEW_RATE_LIMIT',
    'REVIEW_REJECTED',
    'REVIEW_TRUNCATED',
    'REVIEW_PROVIDER',
    'unknown-private',
  ]) {
    const handler = route(
      {},
      {
        progress() {
          throw Object.assign(new Error('private data'), { code })
        },
      },
    )
    const result = await call(handler, 'progress')
    assert.deepEqual(await result.json(), { error: code === 'unknown-private' ? 'UNAVAILABLE' : code })
  }
})

test('historical updates require a confirmation bound to local completed turns', async () => {
  const calls = []
  const handler = route({ observeSession: async (id) => session(id) }, {
    update(sessionId, turns, key) {
      calls.push({ sessionId, turns, key })
      if (key !== 'a'.repeat(64)) throw Object.assign(new Error('private'), { code: 'STALE_UPDATE' })
      return { updating: { done: 0, total: 1 } }
    },
  })
  assert.equal((await call(handler, 'updateBriefing')).status, 400)
  assert.equal(calls.length, 0)
  const stale = await call(handler, 'updateBriefing', { key: 'b'.repeat(64) })
  assert.deepEqual(await stale.json(), { error: 'STALE_UPDATE' })
  const response = await call(handler, 'updateBriefing', { key: 'a'.repeat(64), model: 'ignored', turns: [] })
  assert.equal(response.status, 200)
  assert.equal(calls[1].sessionId, 'root')
  assert.deepEqual(calls[1].turns.map(x => x.turn), [2])
  assert.doesNotMatch(calls[1].turns[0].evidence, /inherited secret/)
})
