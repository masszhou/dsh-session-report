import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { request, readHistory, models } from '../review.js'
import { completedTurns, createSummaries } from '../summaries.js'
import { DatabaseSync } from 'node:sqlite'
import { parseBriefing } from '../briefing.js'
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

function report(end, first = 1) {
  return {
    conclusion: 'Report ' + end,
    phases: [[first, end, 'Stage']],
    topics: [['Topic', [['waiting', 'Check ' + end]]]],
  }
}
function respondBrief({ messages }) {
  const turn = JSON.parse(messages[0].content[0].text.split('当前轮记录\n').at(-1)).turn
  return from(JSON.stringify(report(turn)))
}

async function setup(t, respond = respondBrief) {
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
  const { service, calls, dir, ctx } = await setup(t)
  const events = log(3)
  const turns = completedTurns(events)
  await service.onEnd({ id: 's', inheritedEventCount: 0, readEvents: async () => events }, events.at(-1))
  assert.equal(service.schedule('s', turns).rows.length, 3)
  service.schedule('s', turns)
  await service.idle()
  assert.deepEqual(
    calls.map((x) => x.model),
    ['model1', 'model1', 'model3'],
  )
  calls.forEach(({ messages }, i) => {
    assert.equal(messages.length, 1)
    const [, prev, body] = messages[0].content[0].text.split(/\n(?:上一版简报|当前轮记录)\n/)
    assert.deepEqual(JSON.parse(prev), i ? report(i) : null)
    assert.equal(JSON.parse(body).users, 'task' + (i + 1))
    assert.doesNotMatch(JSON.stringify(messages), /PRIVATE/)
  })
  assert.equal(service.progress('s').pending.length, 0)
  assert.equal(service.progress('s').records.length, 3)
  assert.doesNotMatch((await readFile(join(dir, 'summaries.sqlite'))).toString(), /task3|PRIVATE/)
  const second = createSummaries(ctx, dir, () => 'follow')
  t.after(() => second.dispose())
  assert.ok(
    second
      .schedule('s', turns)
      .rows.every((x) => JSON.parse(x.report).conclusion === 'Report ' + x.turn && !x.pending),
  )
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
  assert.ok(service.schedule('s', turns).rows[0].report)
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
  const { llm, send, calls } = await setup(t, () => from('response'))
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

test('full structured output beyond the previous 2400 character cut survives streaming and persistence', async (t) => {
  const full = report(1)
  full.topics = Array.from({ length: 14 }, (_, i) => ['Topic ' + i, [['done', '结果'.repeat(85)]]])
  const value = JSON.stringify(full)
  assert.ok(value.length > 2400)
  const { service, send } = await setup(t, () => from(value))
  assert.equal(await send(), value)
  service.schedule('s', completedTurns(log(1)))
  await service.idle()
  assert.deepEqual(JSON.parse(service.progress('s').records[0].report), full)
})

test('malformed structure, time travel, gaps, unknown status, wrong row width fail closed', () => {
  const good = report(3)
  for (const value of [
    'broken',
    JSON.stringify(sample),
    JSON.stringify(report(4)),
    JSON.stringify(report(2)),
    JSON.stringify({
      ...good,
      phases: [
        [1, 1, 'a'],
        [3, 3, 'b'],
      ],
      topics: [['T', [null, null]]],
    }),
    JSON.stringify({ ...good, topics: [['T', [['bad', 'bad']]]] }),
    JSON.stringify({ ...good, topics: [['T', [null, null]]] }),
    JSON.stringify({ ...good, topics: [['T', [['done', {}]]]] }),
    JSON.stringify({ ...good, conclusion: '   ' }),
  ])
    assert.throws(() => parseBriefing(value, 1, 3), { code: 'INVALID_REVIEW' })
  assert.deepEqual(
    parseBriefing('```json\n' + JSON.stringify({ ...good, private: 'skip' }) + '\n```', 1, 3),
    good,
  )
})

test('failed middle turn retains last good frame, halts descendants, retry resumes exactly once', async (t) => {
  let fail = true
  const { service, calls } = await setup(t, (o) =>
    fail && calls.length === 2 ? from('not JSON PRIVATE') : respondBrief(o),
  )
  const turns = completedTurns(log(4))
  service.schedule('s', turns)
  await service.idle()
  const { rows } = service.schedule('s', turns)
  assert.deepEqual(JSON.parse(rows[0].report), report(1))
  assert.equal(rows[1].error, 'INVALID_REVIEW')
  assert.equal(rows[2].report, undefined)
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE/)
  await service.idle()
  assert.equal(calls.length, 2)
  fail = false
  service.schedule('s', turns, rows[1].id)
  service.schedule('s', turns, rows[1].id)
  await service.idle()
  assert.equal(calls.length, 5)
  assert.deepEqual(JSON.parse(service.schedule('s', turns).rows.at(-1).report), report(4))
  assert.equal(calls[1].messages[0].content[0].text, calls[2].messages[0].content[0].text)
})

test('legacy summaries seed a single snapshot, never replay old excerpts, preserve original data', async (t) => {
  const { service, calls, dir, configure } = await setup(t, (o) => {
    const prompt = o.messages[0].content[0].text
    if (prompt.includes('初始化仅使用')) return from(JSON.stringify(report(2)))
    if (!prompt.includes('上一版简报')) return from('{"lessons":[]}')
    return from(JSON.stringify({ ...report(3), lessons: [] }))
  })
  const turns = completedTurns(log(3))
  configure('off')
  service.progress('s')
  const db = new DatabaseSync(join(dir, 'summaries.sqlite'))
  for (const item of turns.slice(0, 2))
    db.prepare('INSERT INTO summaries VALUES(?,?,?,?,?,?,?)').run(
      createHash('sha256').update('s').digest('hex'),
      item.id,
      'fake',
      'old',
      'archived-' + item.turn,
      null,
      10,
    )
  db.close()
  assert.equal(service.schedule('s', turns).legacy.length, 2)
  await service.idle()
  assert.equal(calls.length, 0)
  configure('follow')
  const preview = service.schedule('s', turns)
  await service.idle()
  assert.equal(calls.length, 0)
  assert.equal(preview.plan.initialize, true)
  assert.equal(preview.plan.remaining, 4)
  service.update('s', turns, preview.plan.key)
  await service.idle()
  assert.equal(calls.length, 4)
  const seed = JSON.stringify(calls[1].messages)
  assert.match(seed, /archived-1.*archived-2/)
  assert.doesNotMatch(seed, /task[123]/)
  assert.match(calls[3].messages[0].content[0].text, /Report 2.*\n当前轮记录\n.*task3/)
  assert.doesNotMatch(JSON.stringify(calls[3].messages), /archived-/)
  const after = service.schedule('s', turns)
  assert.deepEqual(
    after.rows.map((x) => x.turn),
    [2, 3],
  )
  assert.equal(after.legacy[0].summary, 'archived-1')
  assert.equal(after.plan.total, 0)
  await service.idle()
  assert.equal(calls.length, 4)
})

test('fork-local first turn can start later and aborted input survives', async (t) => {
  const events = log(3)
  const start = events.findIndex((e) => e.data.turn === 3)
  events.at(-1).data.reason.kind = 'aborted'
  const { service, calls } = await setup(t, () => from(JSON.stringify(report(3, 3))))
  await service.onEnd({ id: 's', inheritedEventCount: start, snapshotEvents: () => events }, events.at(-1))
  await service.idle()
  assert.match(JSON.stringify(calls[0].messages), /aborted/)
  assert.doesNotMatch(JSON.stringify(calls[0].messages), /task1|task2/)
  assert.deepEqual(JSON.parse(service.progress('s').records[0].report), report(3, 3))
})

test('edits invalidate exactly the changed turn and its descendants', async (t) => {
  const { service, calls } = await setup(t)
  const events = log(3)
  const before = service.schedule('s', completedTurns(events)).rows
  await service.idle()
  events.find((e) => e.data.content?.[0].text === 'task2').data.content[0].text = 'revised'
  const after = service.schedule('s', completedTurns(events)).rows
  assert.equal(after[0].id, before[0].id)
  assert.notEqual(after[1].id, before[1].id)
  assert.notEqual(after[2].id, before[2].id)
  await service.idle()
  assert.equal(calls.length, 5)
})

test('upgrade leaves old interrupted requests paused until explicit retry', async (t) => {
  const { service, calls, dir } = await setup(t)
  const turns = completedTurns(log(2))
  service.progress('s')
  const db = new DatabaseSync(join(dir, 'summaries.sqlite'))
  db.prepare('INSERT INTO summaries VALUES(?,?,?,?,?,?,?)').run(
    createHash('sha256').update('s').digest('hex'),
    turns[0].id,
    'fake',
    'old',
    null,
    'REVIEW_UNKNOWN',
    10,
  )
  db.close()
  const { rows } = service.schedule('s', turns)
  await service.idle()
  assert.equal(calls.length, 0)
  assert.equal(rows[0].error, 'REVIEW_UNKNOWN')
  service.schedule('s', turns, rows[0].id)
  await service.idle()
  assert.equal(calls.length, 2)
  assert.ok(service.schedule('s', turns).rows.every((x) => x.report))
})

test('briefing meter uses final DSH usage once, persists across opens and isolates sessions', async (t) => {
  let n = 0
  const { service, calls, ctx, dir } = await setup(t, async function* () {
    n++
    yield { type: 'text-delta', text: JSON.stringify(report(n)) }
    if (n === 1) {
      yield { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } }
      yield { type: 'usage', usage: { inputTokens: 5, cacheReadTokens: 90, cacheWriteTokens: 5,
        outputTokens: 20, reasoningTokens: 15 } }
    }
    if (n === 2) yield { type: 'usage', usage: { totalTokens: 400 } }
    yield finish
  })
  const turns = completedTurns(log(3))
  service.schedule('s', turns)
  await service.idle()
  const usage = { calls: 3, reported: 2, tokens: 520, unmetered: 0 }
  assert.deepEqual({ ...service.progress('s').usage }, usage)
  assert.equal(service.progress('other').usage.tokens, null)
  service.dispose()
  const next = createSummaries(ctx, dir, () => 'follow')
  t.after(() => next.dispose())
  assert.deepEqual({ ...next.schedule('s', turns).usage }, usage)
  await next.idle()
  assert.equal(calls.length, 3)
})

test('billed invalid output and manual retry both count, refreshing never double counts', async (t) => {
  let n = 0
  const { service } = await setup(t, async function* () {
    yield { type: 'text-delta', text: ++n === 1 ? 'bad' : JSON.stringify(report(1)) }
    yield { type: 'usage', usage: { inputTokens: 32, outputTokens: 8 } }
    yield finish
  })
  const turns = completedTurns(log(1))
  service.schedule('s', turns)
  await service.idle()
  const failed = service.schedule('s', turns)
  assert.equal(failed.rows[0].error, 'INVALID_REVIEW')
  assert.equal(failed.usage.tokens, 40)
  service.schedule('s', turns, failed.rows[0].id)
  await service.idle()
  const retry = service.schedule('s', turns)
  assert.equal(retry.usage.tokens, 80)
  assert.equal(retry.usage.calls, 2)
  assert.ok(retry.rows[0].report)
})

test('unmetered snapshots remain readable and are not regenerated for lessons or usage', async (t) => {
  const { service, calls, dir } = await setup(t)
  const turns = completedTurns(log(1))
  service.progress('s')
  const db = new DatabaseSync(join(dir, 'summaries.sqlite'))
  db.prepare('INSERT INTO briefings VALUES(?,?,?,?,?,?,?)').run(
    createHash('sha256').update('s').digest('hex'), turns[0].id, 'p', 'm', JSON.stringify(report(1)), null, 3)
  db.close()
  const old = service.schedule('s', turns)
  await service.idle()
  assert.equal(old.usage.unmetered, 1)
  assert.equal(old.usage.tokens, null)
  assert.equal(calls.length, 0)
  assert.deepEqual(JSON.parse(old.rows[0].report), report(1))
})

test('at most two independent lessons survive, preserving a valid briefing on noisy output', () => {
  const parse = (lessons) => parseBriefing(JSON.stringify({ ...report(1), lessons }), 1, 1, { prunes: 21 })
  const one = '本次裁剪使输入下降。'
  assert.deepEqual(parse([]), report(1))
  assert.deepEqual(parse('bad'), report(1))
  assert.deepEqual(parse([
    ['混合结论。第二条。', null], ['多项；结论', null], ['one. two.', null], ['问题？', null],
    ['缺少关联', 'invalid'], ['伪造', 'prunes', 1000], ['长'.repeat(151), null],
    [one, 'prunes'], [one.slice(0, -1), null], ['Keep the verified fallback.', null], ['Extra.', null],
  ]).lessons, [
    { text: one, metric: 'prunes', value: 21, indicator: null },
    { text: 'Keep the verified fallback.', metric: null, value: null, indicator: null },
  ])
})

test('lessons share one call per turn with bounded real metrics and no raw tool data', async (t) => {
  const events = log(2)
  const sample = (inputTokens) => ({ type: 'assistant/message',
    data: { usage: { inputTokens, outputTokens: 4, cacheReadTokens: 10 } } })
  events.splice(events.findIndex(e => e.type === 'turn/end'), 0,
    sample(110), sample(130), sample(50),
    { type: 'tool/call', data: { name: 'read', callId: 'err' } },
    { type: 'tool/result', data: { error: { message: 'PRIVATE' }, message: { toolCallId: 'err' } } },
    ...Array.from({ length: 48 }, () => ({ type: 'compaction/end',
      data: { error: 'litellm.UnsupportedParamsError: reasoning.effort=none is not supported PRIVATE' } })),
  )
  const turns = completedTurns(events)
  const { service, calls } = await setup(t, ({ messages }) => {
    const prompt = messages[0].content[0].text
    const { turn, metrics, diagnostics } = JSON.parse(prompt.split('当前轮记录\n').at(-1))
    if (turn === 1) {
      assert.deepEqual(diagnostics, ['LiteLLM compaction rejected reasoning.effort=none'])
      assert.deepEqual(metrics, { inputRise: 20, inputDrop: 80, toolFailures: 1, compressionFailures: 48 })
    } else assert.deepEqual(metrics, {})
    const lessons = turn === 1 ? [['该路由拒绝 reasoning.effort=none 的压缩请求。', 'compressionFailures']] : []
    return from(JSON.stringify({ ...report(turn), lessons }))
  })
  service.schedule('s', turns)
  await service.idle()
  const { rows } = service.schedule('s', turns)
  assert.equal(calls.length, 2)
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE/)
  const previous = JSON.parse(calls[1].messages[0].content[0].text.split(/\n(?:上一版简报|当前轮记录)\n/)[1])
  assert.deepEqual(previous.lessons, [['该路由拒绝 reasoning.effort=none 的压缩请求。', 'compressionFailures', null]])
  assert.equal(JSON.parse(rows[0].report).lessons[0].value, 48)
  assert.equal(JSON.parse(rows[1].report).lessons, undefined)
})

function insertOld(dir, turns, { seed = false, metered = false } = {}) {
  const digest = (x) => createHash('sha256').update(x).digest('hex')
  const session = digest('s')
  const db = new DatabaseSync(join(dir, 'summaries.sqlite'))
  let id
  for (const turn of turns) {
    id = id ? digest(id + turn.id) : turn.id
    if (seed) db.prepare('INSERT INTO summaries VALUES(?,?,?,?,?,?,?)').run(
      session, turn.id, 'fake', 'old', 'old summary ' + turn.turn, null, 25)
    if (!seed || turn === turns.at(-1)) {
      db.prepare('INSERT INTO briefings VALUES(?,?,?,?,?,?,?)').run(
        session, id, 'fake', 'old', JSON.stringify(report(turn.turn)), null, 50)
      if (metered) db.prepare('INSERT INTO briefing_calls VALUES(?,?,?)').run(session, id, 100)
    }
  }
  db.close()
}

test('legacy prefix: preview is free, stale or duplicate confirmation never spends, only lessons backfill', async (t) => {
  const { service, calls, dir, configure } = await setup(t, async function* ({ messages }) {
    const current = JSON.parse(messages[0].content[0].text.split('当前轮记录\n').at(-1))
    yield { type: 'text-delta', text: JSON.stringify({ lessons: current.turn === 1
      ? [['本路由压缩请求不接受关闭推理。', 'compressionFailures', 'I1']] : [] }) }
    yield { type: 'usage', usage: { totalTokens: 25 } }
    yield finish
  })
  const events = log(4)
  events.splice(2, 0, { type: 'compaction/end', data: {
    error: 'litellm API error (400): UnsupportedParamsError: reasoning.effort=none is not supported PRIVATE',
  } })
  const turns = completedTurns(events)
  service.progress('s')
  insertOld(dir, turns, { seed: true })
  const before = service.schedule('s', turns)
  assert.equal(before.rows.length, 1)
  assert.equal(before.rows[0].metadata.pluginVersion, null)
  assert.equal(before.plan.remaining, 4)
  assert.equal(before.plan.briefing, 0)
  assert.equal(before.plan.lessons, 4)
  assert.equal(before.plan.key, service.schedule('s', turns).plan.key)
  configure('off')
  assert.throws(() => service.update('s', turns, before.plan.key), { code: 'STALE_UPDATE' })
  configure('["new","model"]')
  assert.throws(() => service.update('s', turns, before.plan.key), { code: 'STALE_UPDATE' })
  configure('follow')
  assert.throws(() => service.update('s', completedTurns(log(5)), before.plan.key), { code: 'STALE_UPDATE' })
  await service.idle()
  assert.equal(calls.length, 0)
  service.update('s', turns, before.plan.key)
  assert.throws(() => service.update('s', turns, before.plan.key), { code: 'STALE_UPDATE' })
  await service.idle()
  const after = service.schedule('s', turns)
  assert.equal(after.rows[0].report, before.rows[0].report)
  assert.equal(after.rows[0].saved, before.rows[0].saved)
  assert.equal(after.plan.key, null)
  assert.equal(after.plan.usage.tokens, 100)
  assert.equal(after.usage.unmetered, 1)
  assert.equal(after.lessonFrames.length, 4)
  assert.deepEqual(after.lessonFrames.map(f => f.lessons.length), [1, 0, 0, 0])
  assert.equal(after.lessonFrames[1].metadata.lessons.status, 'complete')
  assert.equal(after.lessonFrames[1].metadata.lessons.tokens, 25)
  assert.match(after.lessonFrames[0].lessons[0].indicator, /HTTP 400.*UnsupportedParamsError.*effort=none/)
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE|old summary|上一版简报/)
  assert.throws(() => service.update('s', turns, before.plan.key), { code: 'STALE_UPDATE' })
  assert.equal(calls.length, 4)
})

test('0.4.1 with zero lessons is complete, plugin-only bumps are free, content versions are independent', async (t) => {
  const { service, dir, ctx, calls } = await setup(t, ({ messages }) => {
    const prompt = messages[0].content[0].text
    const { turn } = JSON.parse(prompt.split('当前轮记录\n').at(-1))
    return from(JSON.stringify(prompt.includes('上一版简报') ?
      { ...report(turn), conclusion: 'Updated ' + turn, lessons: [['Not requested.', null]] } :
      { lessons: [['Take a verified backup.', null, null]] }))
  })
  const turns = completedTurns(log(2))
  service.progress('s')
  insertOld(dir, turns, { metered: true })
  const open = (briefingVersion, lessonsVersion) => {
    const next = createSummaries(ctx, dir, () => 'follow', { pluginVersion: '9.9.9', briefingVersion, lessonsVersion })
    t.after(() => next.dispose())
    return next
  }
  const old = open(1, 1).schedule('s', turns)
  assert.equal(old.plan.total, 0)
  assert.equal(old.rows[1].metadata.pluginVersion, '0.4.1')
  assert.equal(old.lessonFrames[0].lessons.length, 0)
  const lessons = open(1, 2)
  const preview = lessons.schedule('s', turns)
  assert.equal(preview.plan.lessons, 2)
  assert.equal(calls.length, 0)
  lessons.update('s', turns, preview.plan.key)
  await lessons.idle()
  assert.equal(calls.length, 2)
  const main = open(2, 2)
  const p = main.schedule('s', turns)
  assert.equal(p.plan.lessons, 0)
  assert.equal(p.plan.briefing, 2)
  assert.equal(p.rows[1].report, old.rows[1].report)
  main.update('s', turns, p.plan.key)
  await main.idle()
  const done = main.schedule('s', turns)
  assert.equal(calls.length, 4)
  assert.match(calls[3].messages[0].content[0].text, /Updated 1/)
  assert.equal(done.plan.total, 0)
  assert.equal(done.rows[0].metadata.briefingVersion, 2)
  assert.equal(done.rows[0].metadata.lessonsVersion, 2)
  assert.equal(done.lessonFrames[0].lessons[0].text, 'Take a verified backup.')
  assert.equal(done.lessonFrames[0].lessons[0].indicator, null)
  assert.equal(JSON.parse(done.rows[1].report).conclusion, 'Updated 2')
})

test('failed update leaves original visible, survives restart and resumes only uncommitted steps', async (t) => {
  const { service, calls, ctx, dir } = await setup(t, () => from(calls.length === 2 ? '{}' : '{"lessons":[]}'))
  const turns = completedTurns(log(3))
  service.progress('s')
  insertOld(dir, turns)
  const before = service.schedule('s', turns)
  service.update('s', turns, before.plan.key)
  await service.idle()
  service.dispose()
  const next = createSummaries(ctx, dir, () => 'follow')
  t.after(() => next.dispose())
  const partial = next.schedule('s', turns)
  assert.equal(partial.lessonFrames.length, 0)
  assert.equal(partial.plan.remaining, 2)
  assert.equal(partial.plan.error, 'INVALID_REVIEW')
  assert.deepEqual(partial.rows, before.rows)
  await next.idle()
  assert.equal(calls.length, 2)
  assert.throws(() => next.update('s', turns, before.plan.key), { code: 'STALE_UPDATE' })
  next.update('s', turns, partial.plan.key)
  await next.idle()
  assert.equal(calls.length, 4)
  assert.deepEqual(calls.map(x => x.model), ['model1', 'model1', 'model1', 'model3'])
  assert.equal(next.schedule('s', turns).plan.total, 0)
})

test('an aborted history update requires fresh confirmation and preserves completed calls', async (t) => {
  const started = Promise.withResolvers()
  const { service, calls, ctx, dir } = await setup(t, async function* ({ signal }) {
    if (calls.length === 2) {
      started.resolve()
      await new Promise(resolve => signal.addEventListener('abort', resolve))
    }
    yield* from('{"lessons":[]}')
  })
  const turns = completedTurns(log(2))
  service.progress('s')
  insertOld(dir, turns)
  service.update('s', turns, service.schedule('s', turns).plan.key)
  await started.promise
  const next = createSummaries(ctx, dir, () => 'follow')
  t.after(() => next.dispose())
  assert.equal(next.schedule('s', turns).plan.key, null)
  service.dispose()
  await service.idle()
  const state = next.schedule('s', turns)
  assert.equal(state.plan.remaining, 1)
  assert.equal(state.plan.error, 'REVIEW_UNKNOWN')
  assert.equal(calls.length, 2)
  next.update('s', turns, state.plan.key)
  await next.idle()
  assert.equal(calls.length, 3)
  assert.equal(next.schedule('s', turns).plan.total, 0)
})

test('indicator fields must reference matching observed diagnostics and stay out of prose', async (t) => {
  const { service, calls } = await setup(t, () => from(JSON.stringify({
    ...report(1),
    lessons: [
      ['检查工作目录后再执行文件读取。', 'toolFailures', 'I1'],
      ['保留可重现的失败条件。', null, 'PRIVATE'],
    ],
  })))
  const events = log(1)
  events.splice(-1, 0, { type: 'tool/call', data: { name: 'read', callId: 'fail' } },
    { type: 'tool/result', data: { error: { code: 'PERMISSION_DENIED', message: 'EACCES: PRIVATE' },
      message: { toolCallId: 'fail' } } })
  const turns = completedTurns(events)
  service.schedule('s', turns)
  await service.idle()
  const data = service.schedule('s', turns)
  assert.equal(data.plan.total, 0)
  assert.equal(data.rows[0].metadata.pluginVersion, data.plan.pluginVersion)
  assert.equal(data.rows[0].metadata.status, 'complete')
  const [a, b] = data.lessonFrames[0].lessons
  assert.equal(a.indicator, 'read · PERMISSION_DENIED · EACCES')
  assert.doesNotMatch(a.text, /EACCES/)
  assert.equal(b.indicator, null)
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE/)
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE/)
})

test('old lesson with an unambiguous signal can gain an indicator locally', async (t) => {
  const { service, dir, calls } = await setup(t)
  const events = log(1)
  events.splice(-1, 0, ...[150, 70].map(inputTokens => ({
    type: 'assistant/message', data: { usage: { inputTokens, outputTokens: 1 } },
  })))
  const turns = completedTurns(events)
  service.progress('s')
  insertOld(dir, turns, { metered: true })
  const db = new DatabaseSync(join(dir, 'summaries.sqlite'))
  const old = JSON.stringify({ ...report(1), lessons: [{ text: 'Change.', metric: 'inputDrop', value: 80 }] })
  db.prepare('UPDATE briefings SET report=?').run(old)
  db.close()
  const migrated = service.schedule('s', turns)
  assert.equal(migrated.plan.remaining, 0)
  assert.equal(migrated.lessonFrames[0].lessons[0].indicator, '150 → 70 Token')
  assert.equal(migrated.rows[0].report, old)
  await service.idle()
  assert.equal(calls.length, 0)
})
