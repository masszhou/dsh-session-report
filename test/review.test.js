import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { request, readHistory, models } from '../review.js'
import { completedTurns, createSummaries } from '../summaries.js'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'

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
  let configured = 'follow'
  const service = createSummaries(ctx, dir, () => configured)
  t.after(() => service.dispose())
  const send = () => request(llm, 'fake', 'model', 'sample', new AbortController().signal)
  return {
    service,
    dir,
    ctx,
    llm,
    calls,
    send,
    configure: (value) => {
      configured = value
    },
  }
}

function log(n = 2) {
  const events = []
  const add = (type, data) => events.push({ type, data, seq: events.length, time: events.length * 10 })
  for (let turn = 1; turn <= n; turn++) {
    add('turn/start', { turn })
    if (turn !== 2) add('request/header', { header: { config: { provider: 'fake', model: 'model' + turn } } })
    add('user/message', { source: { kind: 'user' }, content: [text('task' + turn)] })
    add('user/message', { source: { kind: 'runtime-context' }, content: [text('PRIVATE')] })
    add('assistant/message', {
      message: { content: [{ type: 'reasoning', text: 'PRIVATE' }, text('done' + turn)] },
    })
    add('tool/call', { name: 'read', arguments: 'PRIVATE' })
    add('tool/result', { message: { content: [text('PRIVATE')] } })
    add('turn/end', { turn, reason: { kind: 'completed' } })
  }
  return events
}

test('catalog skips unavailable providers and non-text models', async (t) => {
  const { llm, calls } = await setup(t)
  assert.deepEqual(await models(llm), [{ provider: 'fake', model: 'model' }])
  assert.deepEqual(await models(), [])
  assert.equal(calls.length, 0)
})

test('live completion, concurrent opens and restart reuse one archive per session and completed turn', async (t) => {
  const { service, calls, dir, ctx } = await setup(t, () => from('saved summary'))
  const events = log(3)
  const turns = completedTurns(events)
  await service.onEnd({ id: 's', inheritedEventCount: 0, readEvents: async () => events }, events.at(-1))
  assert.equal(service.schedule('s', turns).rows.length, 3)
  service.schedule('s', turns)
  await service.idle()
  assert.deepEqual(
    calls.map((x) => x.model),
    ['model3', 'model1', 'model1'],
  )
  assert.match(calls[0].messages[0].content[0].text, /task3/)
  assert.doesNotMatch(JSON.stringify(calls[0]), /task1|task2|PRIVATE/)
  assert.equal(service.progress('s').pending.length, 0)
  assert.equal(service.progress('s').records.length, 3)
  assert.doesNotMatch((await readFile(join(dir, 'summaries.sqlite'))).toString(), /task3|PRIVATE/)
  const second = createSummaries(ctx, dir, () => 'follow')
  t.after(() => second.dispose())
  assert.ok(second.schedule('s', turns).rows.every((x) => x.summary === 'saved summary' && !x.pending))
  second.schedule('other', turns.slice(0, 1))
  await second.idle()
  assert.equal(calls.length, 4)
})

test('inherited, replacement and unfinished messages do not enter summaries', () => {
  const events = log(3)
  const start = events.findIndex((e) => e.data.turn === 2)
  events[start + 1].surfaceOp = { op: 'replace' }
  const turns = completedTurns(events.slice(0, -1), start)
  assert.equal(turns.length, 1)
  assert.doesNotMatch(turns[0].evidence, /PRIVATE|task1|task2|task3/)
  assert.match(turns[0].evidence, /done2/)
})

test('disabled mode, configured model, changed model and changed evidence', async (t) => {
  const { service, calls, configure } = await setup(t)
  const turns = completedTurns(log(1))
  configure('off')
  assert.equal(service.schedule('s', turns).disabled, true)
  await service.idle()
  assert.equal(calls.length, 0)
  configure('["override","fast"]')
  service.schedule('s', turns)
  await service.idle()
  assert.deepEqual([calls[0].provider, calls[0].model], ['override', 'fast'])
  configure('follow')
  service.schedule('s', turns, turns[0].id)
  const edited = log(1)
  edited[2].data.content = [text('edited')]
  service.schedule('s', completedTurns(edited))
  await service.idle()
  assert.equal(calls.length, 2)
})

test('unknown route does not use a different model and failures need explicit retry', async (t) => {
  const { service, calls, configure } = await setup(t)
  const turns = completedTurns(log(1).filter((e) => e.type !== 'request/header'))
  service.schedule('s', turns)
  await service.idle()
  configure('["fake","model"]')
  assert.equal(service.schedule('s', turns).rows[0].error, 'MODEL_UNAVAILABLE')
  assert.equal(calls.length, 0)
  service.schedule('s', turns, turns[0].id)
  await service.idle()
  assert.equal(calls.length, 1)
  assert.ok(service.schedule('s', turns).rows[0].summary)
})

test('provider failures persist without automatic redispatch or error body', async (t) => {
  const { service, calls } = await setup(t, async function* () {
    throw Object.assign(new Error('PRIVATE'), { status: 429 })
  })
  const turns = completedTurns(log(1))
  service.schedule('s', turns)
  await service.idle()
  assert.equal(service.schedule('s', turns).rows[0].error, 'REVIEW_RATE_LIMIT')
  assert.doesNotMatch(JSON.stringify(service.progress('s')), /PRIVATE/)
  await service.idle()
  assert.equal(calls.length, 1)
})

test('partial, tool and empty outputs fail', async (t) => {
  const { llm, send } = await setup(t)
  for (const chunks of [
    [{ type: 'tool-call-delta' }],
    [finish],
    [{ type: 'text-delta', text: 'partial' }],
    [{ type: 'finish', reason: { kind: 'max-tokens' } }],
  ]) {
    llm.stream = async function* () {
      yield* chunks
    }
    await assert.rejects(send())
  }
})

test('plugin unload cancels active request and skips queued work', async (t) => {
  const started = Promise.withResolvers()
  const { service, calls } = await setup(t, async function* ({ signal }) {
    started.resolve(signal)
    await new Promise((resolve) => signal.addEventListener('abort', resolve))
    yield finish
  })
  service.schedule('s', completedTurns(log()))
  const signal = await started.promise
  service.dispose()
  assert.equal(signal.aborted, true)
  await service.idle()
  assert.equal(calls.length, 1)
})

test('legacy history remains read-only and rejects symlinks', async (t) => {
  const { dir } = await setup(t)
  const file = join(dir, createHash('sha256').update('s').digest('hex'))
  await mkdir(file)
  const id = randomUUID()
  await writeFile(
    join(file, id + '.json'),
    JSON.stringify({ ...sample, id, at: 1, provider: 'p', model: 'm', facts: { tokens: 22 } }),
  )
  const [record] = await readHistory(dir, 's')
  assert.equal(record.id, id)
  assert.deepEqual(record.sections, sample.sections)
  assert.equal(record.facts.tokens, 22)
  if (process.platform !== 'win32') {
    await symlink(file, join(dir, createHash('sha256').update('other').digest('hex')))
    await assert.rejects(readHistory(dir, 'other'), { code: 'STORAGE_FAILED' })
  }
})

test('prepared reviews use supported reasoning, honor configured caps and never retry', async (t) => {
  const { llm, send, calls } = await setup(t)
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
    await send()
    assert.equal(calls.at(-1).messages[0].content[0].text, 'sample')
    assert.equal(calls.at(-1).maxTokens, 3000)
  }
  assert.equal(calls.length, cases.length)
})

test('provider failures have safe, actionable categories without leaking raw messages', async (t) => {
  const { llm, send, service } = await setup(t)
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
      await assert.rejects(send(), { message: code, code })
    }
  }
  assert.deepEqual(service.progress('sid').records, [])
})

test('two host instances claim missing work only once and interrupted calls require manual retry', async (t) => {
  const started = Promise.withResolvers()
  const { service, calls, dir, ctx } = await setup(t, async function* ({ signal }) {
    started.resolve()
    await new Promise((resolve) => signal.addEventListener('abort', resolve))
    yield finish
  })
  const turns = completedTurns(log(1))
  const other = createSummaries(ctx, dir, () => 'follow')
  t.after(() => other.dispose())
  service.schedule('s', turns)
  other.schedule('s', turns)
  await started.promise
  service.dispose()
  await Promise.all([service.idle(), other.idle()])
  assert.equal(other.schedule('s', turns).rows[0].error, 'REVIEW_UNKNOWN')
  assert.equal(calls.length, 1)
})
