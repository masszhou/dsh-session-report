import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, realpath, rm, stat, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createReviews } from '../review.js'

const sample = {
  goalCount: 2,
  mistakes: 'Insufficient evidence',
  sections: {
    context: 'One source needed.',
    progress: 'Two built artifacts.',
    alignment: 'Two goals remain.',
    redundancy: 'Not established.',
    interference: 'No evidence.',
    transfer: 'Supply the log.',
    knowledge: 'Parser verified.',
  },
}
const text = (text) => ({ type: 'text', text })
const user = (...content) => ({ type: 'user/message', data: { source: { kind: 'user' }, content } })
const answer = (...content) => ({ type: 'assistant/message', data: { turn: 1, message: { content } } })
const finish = { type: 'finish', reason: { kind: 'stop' } }
const from = async function* (value) {
  yield { type: 'reasoning-delta', text: 'Never save this.' }
  yield { type: 'text-delta', text: value }
  yield { type: 'block-end', block: text(value) }
  yield finish
}

async function setup(t, respond = () => from(JSON.stringify(sample))) {
  const base = await realpath(tmpdir())
  const dir = await mkdtemp(join(base, 'session-report-review-'))
  t.after(async () => {
    assert.equal(dirname(dir), base)
    assert.equal(await realpath(dir), dir)
    await rm(dir, { recursive: true })
  })
  const calls = []
  const llm = {
    listProviders: () => [{ id: 'offline' }, { id: 'fake' }],
    async listModels(provider) {
      if (provider === 'offline') throw new Error('not configured')
      return [
        { id: 'model', provider },
        { id: 'image', provider, inputModalities: ['image'] },
      ]
    },
    stream(options) {
      calls.push(options)
      return respond(options)
    },
  }
  const ctx = { get: (key) => (key === 'llm' ? llm : null) }
  const service = createReviews(ctx, dir)
  t.after(() => service.dispose())
  const preview = (sid = 'sid', events = [], facts = {}, audit = {}, locale = 'en') =>
    service.preview(sid, events, facts, audit, locale)
  const send = (id, sid = 'sid') => service.run(sid, id, 'fake', 'model')
  return { service, preview, send, dir, ctx, llm, calls }
}

test('only registered text models; no model dispatch before explicit send', async (t) => {
  const { service, preview, calls, llm, dir } = await setup(t)
  assert.deepEqual(await createReviews({ get: () => undefined }, dir).models(), [])
  assert.deepEqual(await service.models(), [{ provider: 'fake', model: 'model' }])
  const { id } = preview()
  llm.listModels = async () => []
  await assert.rejects(service.run('sid', id, 'fake', 'model'), { code: 'MODEL_UNAVAILABLE' })
  await assert.rejects(service.run('sid', preview().id, 'bogus', 'model'), { code: 'MODEL_UNAVAILABLE' })
  assert.equal(calls.length, 0)
  assert.deepEqual(await readdir(dir), [])
})

test('exact preview, numeric snapshots and sanitized, isolated evidence', async (t) => {
  const { preview, send, calls, dir, service, ctx } = await setup(t)
  const events = [
    { type: 'turn/start', data: { turn: 1 } },
    user(
      text(
        'First request. https://private.test/?token=PRIVATE sk-PRIVATE1234 github_pat_PRIVATE Bearer PRIVATE API_KEY=PRIVATE',
      ),
    ),
    { type: 'user/message', data: { source: { kind: 'inject' }, content: [text('PRIVATE')] } },
    { ...user(text('PRIVATE')), surfaceOp: { op: 'replace' } },
    user(text('run --api-key PRIVATE')),
    user(text('password: PRIVATE')),
    { type: 'system/message', data: { message: { content: [text('PRIVATE')] } } },
    user(text('-----BEGIN PRIVATE KEY-----\nPRIVATE\n-----END PRIVATE KEY-----')),
    answer(
      { type: 'reasoning', text: 'PRIVATE' },
      { type: 'tool-call', arguments: 'PRIVATE' },
      text('Recent answer.'),
    ),
    { type: 'tool/result', data: { message: { content: [text('PRIVATE')] } } },
  ]
  const facts = {
    input: 12,
    output: 9,
    tools: 7,
    goals: 1,
    completed: 0,
    turns: [{ n: 1, notes: 'PRIVATE' }],
    metadata: 'PRIVATE',
  }
  const audit = {
    failures: [{ kind: 'model', detail: 'PRIVATE' }],
    network: [{ site: 'PRIVATE' }],
    repeats: [{ tool: 'PRIVATE' }],
  }
  const draft = preview('sid', events, facts, audit, 'zh')
  assert.match(draft.text, /独立回顾/)
  assert.match(draft.text, /First request/)
  assert.match(draft.text, /Recent answer/)
  assert.doesNotMatch(draft.text, /PRIVATE|private.test/)
  assert.equal(calls.length, 0)
  facts.input = 0
  events.push(user(text('Late edit')))
  const record = await send(draft.id)
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].messages, [{ role: 'user', content: [text(draft.text)] }])
  assert.equal(calls[0].tools, undefined)
  assert.equal(calls[0].sessionId, undefined)
  assert.equal(record.facts.tokens, 21)
  assert.equal(record.facts.modelFailures, 1)
  assert.equal(record.facts.toolCalls, 7)
  assert.equal(record.facts.turns, 1)
  assert.equal(record.goalCount, 2)
  assert.equal(record.facts.trackedGoals, 1)
  assert.equal(record.facts.completedGoals, 0)
  assert.deepEqual(record.sections, sample.sections)
  const [sub] = await readdir(dir)
  const file = join(dir, sub, record.id + '.json')
  assert.doesNotMatch(await readFile(file, 'utf8'), /First request|Recent answer|PRIVATE|Never save|Late edit/)
  if (process.platform !== 'win32') {
    assert.equal((await stat(join(dir, sub))).mode & 0o777, 0o700)
    assert.equal((await stat(file)).mode & 0o777, 0o600)
  }
  assert.deepEqual(await createReviews(ctx, dir).history('sid'), [record])
  assert.deepEqual(await service.history('other'), [])
  assert.doesNotMatch(preview('sid').text, /Parser verified|First request/)
})

test('only bounded first and recent excerpts; no old reviews or private keys', async (t) => {
  const { preview } = await setup(t)
  const events = Array.from({ length: 60 }, (_, i) => user(text(`Message-${i}: ` + 'x'.repeat(1000))))
  const draft = preview('sid', events)
  assert.match(draft.text, /Message-0:/)
  assert.match(draft.text, /Message-59:/)
  assert.doesNotMatch(draft.text, /Message-20:/)
  assert.ok(draft.text.length < 8000)
})

test('session-bound, single-use, time-limited and bounded preview cache', async (t) => {
  const { preview, send, calls } = await setup(t)
  const { id } = preview()
  await assert.rejects(send(id, 'other'), { code: 'PREVIEW_EXPIRED' })
  const [a, b] = await Promise.allSettled([send(id), send(id)])
  assert.equal(a.status, 'fulfilled')
  assert.equal(b.reason.code, 'PREVIEW_EXPIRED')
  const evicted = preview()
  for (let i = 0; i < 32; i++) preview()
  await assert.rejects(send(evicted.id), { code: 'PREVIEW_EXPIRED' })
  const stale = preview()
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 600_000)
  await assert.rejects(send(stale.id), { code: 'PREVIEW_EXPIRED' })
  assert.equal(calls.length, 1)
})

test('concurrent reviews persist independently even across service instances', async (t) => {
  const { preview, service, dir, ctx, send } = await setup(t)
  const other = createReviews(ctx, dir)
  t.after(() => other.dispose())
  const records = await Promise.all(
    Array.from({ length: 10 }, (_, n) => {
      const draft = (n % 2 ? service : other).preview('sid', [], { steps: n }, {}, 'en')
      return n % 2 ? send(draft.id) : other.run('sid', draft.id, 'fake', 'model')
    }),
  )
  assert.equal(new Set(records.map((item) => item.id)).size, 10)
  const history = await service.history('sid')
  assert.deepEqual(
    history.map((record) => record.at),
    records.map((record) => record.at).sort((a, b) => a - b),
  )
  assert.deepEqual(history.map((record) => record.facts.steps).sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.deepEqual((await send(preview('..').id, '..')).sections, sample.sections)
  assert.equal((await readdir(dir)).length, 2)
})

test('malformed, partial or failed output is never recorded or exposed', async (t) => {
  const { preview, send, service, llm } = await setup(t)
  for (const invalid of [
    'PRIVATE',
    '{}',
    JSON.stringify({ ...sample, sections: {} }),
    JSON.stringify({ ...sample, goalCount: -1 }),
  ]) {
    llm.stream = () => from(invalid)
    await assert.rejects(send(preview().id), { message: 'INVALID_REVIEW' })
  }
  for (const reason of ['error', 'max-tokens', 'tool-calls', 'aborted', null]) {
    llm.stream = async function* () {
      yield { type: 'text-delta', text: JSON.stringify(sample) }
      if (reason) yield { type: 'finish', reason: { kind: reason, failure: { message: 'PRIVATE' } } }
    }
    await assert.rejects(send(preview().id), {
      message: reason === 'max-tokens' ? 'REVIEW_TRUNCATED' : 'REVIEW_FAILED',
    })
  }
  llm.stream = () => {
    throw new Error('PRIVATE')
  }
  await assert.rejects(send(preview().id), { message: 'REVIEW_FAILED' })
  assert.deepEqual(await service.history('sid'), [])
})

test('delta-only fenced JSON is accepted without persisting unexpected keys or secrets', async (t) => {
  const { preview, send } = await setup(t, async function* () {
    const data = { ...sample, mistakes: 'Access token=PRIVATE', goalCount: null, extras: 'PRIVATE' }
    yield { type: 'text-delta', text: '```json\n' + JSON.stringify(data) + '\n```' }
    yield finish
  })
  const result = await send(preview().id)
  assert.equal(result.goalCount, null)
  assert.equal(result.facts.tokens, null)
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/)
})

test('unload cancels active request and prevents replay', async (t) => {
  const started = Promise.withResolvers()
  const { preview, send, service } = await setup(t, async function* ({ signal }) {
    started.resolve(signal)
    await new Promise((resolve) => signal.addEventListener('abort', resolve))
    yield finish
  })
  const second = preview()
  const request = send(preview().id)
  const signal = await started.promise
  service.dispose()
  assert.equal(signal.aborted, true)
  await assert.rejects(request, { code: 'REVIEW_FAILED' })
  await assert.rejects(send(second.id), { code: 'PREVIEW_EXPIRED' })
  assert.deepEqual(await service.history('sid'), [])
})

test(
  'storage rejects substituted directories without following links',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { dir, ctx } = await setup(t)
    const root = join(dir, 'substitute')
    await symlink(dir, root)
    const service = createReviews(ctx, root)
    t.after(() => service.dispose())
    await assert.rejects(service.history('sid'), { code: 'STORAGE_FAILED' })
    const { id } = service.preview('sid', [], {}, {}, 'en')
    await assert.rejects(service.run('sid', id, 'fake', 'model'), { code: 'STORAGE_FAILED' })
    assert.deepEqual(await readdir(dir), ['substitute'])
  },
)

test('expanded credential placeholders do not poison a saved history', async (t) => {
  const long = { ...sample, sections: { ...sample.sections, context: 'bearer a '.repeat(26).trim() } }
  const { preview, send, service } = await setup(t, () => from(JSON.stringify(long)))
  const saved = await send(preview().id)
  const [record] = await service.history('sid')
  assert.deepEqual(record, saved)
  assert.ok(record.sections.context.length <= 240)
})

test('common key assignments and provider token prefixes stay out of previews', async (t) => {
  const { preview } = await setup(t)
  for (const prefix of [
    'AWS_SECRET_ACCESS_KEY=',
    'SECRET_KEY=',
    'passphrase: ',
    'my password is ',
    '密码是',
    'xoxb-',
    'AIza',
    'sk_live_',
    'glpat-',
    'npm_',
    'ssh-rsa ',
  ]) {
    const draft = preview('sid', [user(text(`${prefix}TESTVALUE12345678901234567890123456789`))])
    assert.doesNotMatch(draft.text, /TESTVALUE/, prefix)
  }
})

test('normalize hidden separators before masking preview and stored feedback', async (t) => {
  const value = 'token\0=TESTVALUE'
  const { preview, send, service } = await setup(t, () => from(JSON.stringify({ ...sample, mistakes: value })))
  const content = ['private_key=', 'SECRET_KEY_BASE=', 'token\0=', 'api\u200bkey:']
    .map((k) => k + 'TESTVALUE')
    .join('\n')
  const draft = preview('sid', [user(text(content)), answer(text(content))])
  assert.doesNotMatch(draft.text, /TESTVALUE/)
  const record = await send(draft.id)
  assert.doesNotMatch(record.mistakes, /TESTVALUE/)
  assert.deepEqual(await service.history('sid'), [record])
})

test('prepared reviews use supported reasoning, honor configured caps and never retry', async (t) => {
  const { llm, send, preview, calls } = await setup(t)
  const cases = [
    [undefined, undefined],
    [{ efforts: [{ id: 'off' }, { id: 'medium' }, { id: 'low' }] }, 'low'],
    [{ defaultEffort: 'off', efforts: [{ id: 'medium' }] }, 'medium'],
    [{ defaultEffort: 'high', efforts: [{ id: 'low' }, { id: 'high' }] }, 'high'],
    [{ efforts: [{ id: 'off' }] }, undefined],
  ]
  for (const [reasoning, expected] of cases) {
    llm.prepareCall = async (route, signal, configure) => {
      const config = { ...route, ...configure({}, { reasoning, defaultMaxTokens: 3000 }) }
      assert.equal(signal.aborted, false)
      return {
        config,
        stream: (options) => {
          assert.equal(options.model, 'model')
          assert.equal(options.reasoningEffort, expected)
          assert.equal(options.maxTokens, 3000)
          return llm.stream(options)
        },
      }
    }
    const draft = preview()
    await send(draft.id)
    assert.equal(calls.at(-1).messages[0].content[0].text, draft.text)
    assert.equal(calls.at(-1).maxTokens, 3000)
  }
  assert.equal(calls.length, cases.length)
})

test('provider failures have safe, actionable categories without leaking raw messages', async (t) => {
  const { llm, send, preview, service } = await setup(t)
  for (const [failure, code] of [
    [{ status: 400, message: 'PRIVATE reasoning.effort=none is not supported' }, 'REVIEW_EFFORT'],
    [{ code: 'UNSUPPORTED_REASONING_EFFORT' }, 'REVIEW_EFFORT'],
    [{ status: 400 }, 'REVIEW_REJECTED'],
    [{ status: 401 }, 'REVIEW_AUTH'],
    [{ status: 403 }, 'REVIEW_AUTH'],
    [{ status: 429 }, 'REVIEW_RATE_LIMIT'],
    [{ code: 'TIMEOUT' }, 'REVIEW_TIMEOUT'],
    [{ status: 502 }, 'REVIEW_PROVIDER'],
  ]) {
    for (const throws of [false, true]) {
      llm.stream = async function* () {
        if (throws) throw Object.assign(new Error('PRIVATE'), failure)
        yield { type: 'finish', reason: { kind: 'error', failure: { message: 'PRIVATE', ...failure } } }
      }
      await assert.rejects(send(preview().id), { message: code, code })
    }
  }
  assert.deepEqual(await service.history('sid'), [])
})
