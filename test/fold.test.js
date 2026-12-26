import test from 'node:test'
import assert from 'node:assert/strict'
import { fold } from '../fold.js'

function log() {
  const events = []
  function emit(type, time, data, surfaceOp) {
    const seq = events.length
    events.push({ type, time, data, seq, ...(surfaceOp && { surfaceOp }) })
    return seq
  }
  function start(time, turn = 1) {
    emit('turn/start', time, { turn })
  }
  function end(time, turn = 1, kind = 'completed') {
    emit('turn/end', time, { turn, reason: { kind } })
  }
  function response(time, content, usage, extra) {
    return emit(
      'assistant/message',
      time,
      {
        turn: 1,
        step: 1,
        message: { role: 'assistant', source: { kind: 'model' }, content },
        stream: [],
        usage,
        ...extra,
      },
      'append',
    )
  }
  return { events, emit, start, end, response }
}
const text = (text) => ({ type: 'text', text })
const system = (body) => ({
  turn: 1,
  step: 1,
  message: { role: 'system', source: { kind: 'system-prompt' }, content: [text(body)] },
})
const user = (body) => ({ role: 'user', source: { kind: 'user' }, content: [text(body)] })
const replace = (startSeq, endSeq = startSeq) => ({ op: 'replace', startSeq, endSeq })
const usage = {
  inputTokens: 10,
  cacheReadTokens: 70,
  cacheWriteTokens: 20,
  outputTokens: 15,
  totalTokens: 115,
  reasoningTokens: 4,
}

test('closed and open turns exclude idle time; provider accounting and estimates remain separate', () => {
  const { events, emit, start, end, response } = log()
  start(0)
  emit('step/start', 1, { turn: 1, step: 1 })
  emit('user/message', 2, user('Hi'), 'append')
  const call = { type: 'tool-call', name: 'read', arguments: '{}', id: 'tc' }
  response(50, [{ type: 'reasoning', text: 'thoughts' }, text('look'), call], usage)
  emit('tool/call', 51, { turn: 1, step: 1, callId: 'tc', name: 'read', arguments: '{}' })
  emit(
    'tool/result',
    95,
    { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'tc', content: [text('contents')] } },
    'append',
  )
  emit('step/end', 96, { turn: 1, step: 1 })
  response(99, [text('done')], { inputTokens: 120, outputTokens: 6 }, { step: 2 })
  end(100)
  start(90000, 2)
  response(90050, [text('partial')], undefined, { interrupted: true, turn: 2 })
  const before = structuredClone(events)
  const facts = fold(events, 90100)
  assert.deepEqual(events, before)
  assert.deepEqual(facts.turns, [
    {
      contextMix: { prompt: 0, schemas: 0, human: 9, assistant: 9, injected: 0, skills: 0, calls: 16 },
      n: 1,
      start: 0,
      end: 100,
      activeMs: 100,
      cacheRead: 70,
      peakInput: 120,
      peakStep: 2,
      compactionsThrough: 0,
      monitor: {
        steps: 2, reported: 2, first: 100, last: 120, growth: 20, perStep: null,
        failures: 0, prunes: 0, status: 'ended',
      },
      input: 220,
      output: 21,
      tools: 1,
      reasoning: 4,
      answer: 10,
      args: 6,
      compactions: 0,
    },
    {
      contextMix: { prompt: 0, schemas: 0, human: 9, assistant: 18, injected: 0, skills: 0, calls: 16 },
      n: 2,
      start: 90000,
      end: 90100,
      activeMs: 100,
      cacheRead: null,
      peakInput: null,
      peakStep: null,
      compactionsThrough: 0,
      monitor: {
        steps: 1, reported: 0, first: null, last: null, growth: null, perStep: null,
        failures: 0, prunes: 0, status: 'open',
      },
      input: null,
      output: null,
      tools: 0,
      reasoning: null,
      answer: 6,
      args: 0,
      compactions: 0,
    },
  ])
  assert.deepEqual([facts.start, facts.end, facts.activeMs], [0, 90100, 200])
  assert.deepEqual([facts.input, facts.output, facts.cacheRead], [220, 21, 70])
  assert.deepEqual([facts.steps, facts.usageSamples, facts.tools, facts.replies], [3, 2, 1, 1])
  assert.deepEqual([facts.reasoning, facts.answer, facts.args], [4, 16, 6])
})

test('absent samples are not zero, zero counters are measured and output bounds reasoning', () => {
  const { events, start, response } = log()
  const empty = fold(events, 90)
  for (const key of [
    'input',
    'output',
    'cacheRead',
    'cacheWrite',
    'uncached',
    'latestInput',
    'peakInput',
    'reasoning',
    'answer',
    'args',
    'context',
    'system',
    'compactionTokens',
  ]) {
    assert.equal(empty[key], null)
  }
  start(10)
  response(12, [{ type: 'reasoning', text: 'test' }])
  assert.equal(fold(events, 20).reasoning, 5)
  response(14, [text('OK')], { inputTokens: 0, outputTokens: 0, reasoningTokens: 4, cacheReadTokens: 0 })
  const f = fold(events, 20)
  assert.deepEqual([f.input, f.output, f.reasoning, f.cacheRead, f.replies], [0, 0, 5, 0, 1])
})

test('inherited prefixes supply input context only; restore boundaries keep older own turns', () => {
  const { events, emit, start, end, response } = log()
  start(1)
  emit('system/message', 2, system('head'), 'append')
  emit('user/message', 3, user('ask'), 'append')
  response(10, [text('old')], usage)
  end(11)
  emit('session/end-seed', 11, { inherited: true })
  start(12, 2)
  emit('tool/call', 13, { callId: 'old', name: 'read', turn: 2, step: 1, arguments: '{}' })
  emit('session/end-seed', 13, { inherited: true })
  end(13, 2, 'forked')
  start(300, 3)
  response(305, [text('new')], usage, { turn: 3 })
  end(310, 3)
  const child = fold(events, 2000)
  assert.deepEqual(
    [child.input, child.tools, child.start, child.end, child.system, child.context],
    [100, 0, 300, 310, 5, 23],
  )
  emit('session/end-seed', 1000, {})
  start(1200, 4)
  end(1300, 4, 'error')
  const restored = fold(events, 2000)
  assert.deepEqual(
    restored.turns.map((t) => t.n),
    [3, 4],
  )
  assert.equal(restored.activeMs, 110)
})

test('latest input honors non-monotone surface replacements and schemas, excluding latest output', () => {
  const { events, emit, start, response } = log()
  start(1)
  const tools = [{ name: 'read', parameters: {}, description: 'Read text' }]
  emit('request/header', 2, { header: { tools }, reason: 'initial' })
  const head = emit('system/message', 3, system('obsolete'), 'append')
  const first = emit('user/message', 4, user('old'), 'append')
  const last = response(5, [text('very old')], usage)
  emit('compaction/summary', 6, { compactionId: 'c', usage, shadowedSeqs: [first, last] })
  emit('user/message', 7, user('new'), replace(first, last))
  emit('system/message', 8, system('head'), replace(head))
  response(10, [text('not part of latest input')], usage)
  const f = fold(events, 10)
  assert.equal(f.system, 5)
  assert.equal(f.context, 5 + 9 + Math.ceil(JSON.stringify(tools).length / 4) + 4)
  assert.deepEqual([f.steps, f.usageSamples, f.compactions, f.turns[0].compactions], [2, 2, 1, 1])
  assert.deepEqual([f.input, f.output, f.compactionTokens, f.cacheRead, f.reasoning], [300, 45, 115, 210, 8])
})

test('manual summaries are not attributed to an adjacent turn; failed compactions and pruning are not summaries', () => {
  const { events, emit, start, end } = log()
  start(10)
  end(20)
  emit('compaction/prune', 25, { shadowedSeqs: [] })
  emit('compaction/start', 30, { turn: null, compactionId: 'a' })
  emit('compaction/end', 32, { turn: null, compactionId: 'a', error: 'failed' })
  emit('compaction/start', 40, { turn: null, compactionId: 'b' })
  emit('compaction/summary', 80, { usage, compactionId: 'b' })
  emit('compaction/end', 85, { turn: null, compactionId: 'b' })
  const f = fold(events, 100)
  assert.deepEqual(
    [f.compactions, f.input, f.output, f.turns[0].compactions, f.turns[0].input],
    [1, 100, 15, 0, null],
  )
})

test('count successful unique Git summaries and durable presented paths, not attempts or echoed arguments', () => {
  const { events, start, emit } = log()
  start(1)
  function shell(callId, command, body, isError = false) {
    emit('tool/call', 2, { name: 'bash', callId, arguments: JSON.stringify({ command }), turn: 1, step: 1 })
    emit(
      'tool/result',
      3,
      { turn: 1, step: 1, message: { role: 'tool', toolCallId: callId, isError, content: [text(body)] } },
      'append',
    )
  }
  shell('1', 'git add file && git commit -m ok', '[main (root-commit) a1b2c3d] First')
  shell('2', 'git commit --amend', '[main a1b2c3d] First')
  shell('3', 'git commit', '[main 1234567] Failed\n[exit code: 1]')
  shell('4', 'git commit', '[main 9999999] Interrupted', true)
  shell('5', 'echo git commit', '[main 1234567] Not a commit')
  shell('6', 'git commit --dry-run', 'files staged')
  const ptc = {
    rootCallId: 'r',
    parentCallId: 'r',
    subCallId: 'r:ptc:1',
    name: 'bash',
    arguments: { command: 'git -C dir commit -m title' },
  }
  emit('tool/ptc-dispatch-start', 4, ptc)
  emit('tool/ptc-dispatch', 5, { ...ptc, isError: false, content: [text('[detached HEAD 7654321] Title')] })
  emit('tool/call', 6, { name: 'present', callId: 'p', arguments: '{"files":[{"path":"failed"}]}' })
  emit('tool/result', 7, { message: { toolCallId: 'p', isError: true, content: [text('failed')] } }, 'append')
  emit('deliverables/presented', 8, { turn: 1, callId: 'q', files: [{ path: '/a.txt' }, { path: '/b.txt' }] })
  emit('deliverables/presented', 9, { turn: 1, callId: 's', files: [{ path: '/a.txt' }] })
  const f = fold(events, 10)
  assert.deepEqual([f.commits, f.artifacts, f.tools], [2, 2, 8])
  assert.equal(JSON.stringify(f).includes('a.txt'), false)
})

test('step samples use distinct identities across turns and do not duplicate session usage', () => {
  const { events, start, end, emit, response } = log()
  start(1)
  emit('step/start', 2, { turn: 1, step: 1 })
  response(3, [text('ok')], usage)
  emit('tool/call', 4, { turn: 1, step: 1, name: 'read' })
  emit('step/end', 6, { turn: 1, step: 1 })
  end(7)
  start(30, 2)
  emit('step/start', 32, { turn: 2, step: 1 })
  response(33, [text('second')], usage, { turn: 2, step: 1 })
  const f = fold(events, 40)
  assert.deepEqual(
    f.timeline.map((x) => [x.n, x.turn, x.step, x.activeMs, x.tools, x.input, x.output]),
    [
      [1, 1, 1, 4, 1, 100, 15],
      [2, 2, 1, 8, 0, 100, 15],
    ],
  )
  assert.equal(f.input, 200)
  assert.equal(f.activeMs, 16)
})

test('seven input categories split assistant text and calls, count skill results once and exclude reasoning', () => {
  const { events, start, emit, response } = log()
  start(1)
  emit('step/start', 2, { turn: 1, step: 1 })
  emit('system/message', 3, system('head'))
  emit('request/header', 4, { header: { tools: [{}] } })
  emit('user/message', 5, user('ask'))
  emit('user/message', 6, { ...user('cat'), source: { kind: 'skill-catalog' } })
  emit('user/message', 7, { ...user('run'), source: { kind: 'skill-invocation' } })
  emit('developer/message', 8, { message: { content: [text('dev')] } })
  emit('user/message', 9, { ...user('env'), source: { kind: 'runtime-context' } })
  response(10, [
    text('working'),
    { type: 'reasoning', text: 'not counted' },
    { type: 'tool-call', name: 'skill', arguments: '{}', id: 's' },
  ])
  emit('tool/result', 11, { message: { toolCallId: 's', content: [text('body')] } })
  emit('tool/result', 12, { message: { toolCallId: 'r', content: [text('file')] } })
  emit('step/start', 13, { step: 2, turn: 1 })
  response(14, [text('done')])
  const f = fold(events, 15)
  assert.deepEqual(f.timeline[0].contextMix, {
    prompt: 5,
    schemas: 5,
    human: 9,
    assistant: 0,
    injected: 18,
    skills: 18,
    calls: 0,
  })
  assert.deepEqual(f.contextMix, {
    prompt: 5,
    schemas: 5,
    human: 9,
    assistant: 10,
    injected: 18,
    skills: 27,
    calls: 16,
  })
  assert.deepEqual(f.contextMix, f.timeline[1].contextMix)
  assert.deepEqual(f.contextMix, f.turns[0].contextMix)
  assert.equal(f.context, 90)
})

test('mixed replies leave both categories on replacement and only visible text counts as assistant input', () => {
  const { events, start, emit, response } = log()
  start(1)
  emit('user/message', 2, user('ask'))
  const call = { type: 'tool-call', name: 'read', arguments: '{}', id: 'tc' }
  const seq = response(3, [text('one'), text('two'), call], usage)
  emit('assistant/attempt', 4, {})
  const before = fold(events, 4)
  assert.equal(before.contextMix.assistant, 14)
  assert.equal(before.contextMix.calls, 6)
  assert.equal(before.context, 29)

  emit('developer/message', 5, { message: { content: [text('sum')] } }, replace(seq))
  response(6, [text('  '), { type: 'reasoning', text: 'thinking' }, { ...call, id: 'tc2' }], usage)
  response(7, [text('latest reply')], usage)
  const after = fold(events, 7)
  assert.equal(after.contextMix.assistant, 0)
  assert.equal(after.contextMix.calls, 6)
  assert.equal(after.contextMix.injected, 9)
  assert.equal(after.context, 24)
  assert.equal(after.output, 45)
})

test('latest and peak are individual prompts while cache reads accumulate by turn and step', () => {
  const { events, start, end, emit, response } = log()
  start(1, 18)
  emit('step/start', 2, { step: 55 })
  response(3, [text('peak')], { inputTokens: 1812, cacheReadTokens: 850896, outputTokens: 63 })
  emit('step/end', 4, { step: 55 })
  emit('step/start', 5, { step: 56 })
  response(6, [text('next')], usage)
  end(7, 18)
  start(8, 19)
  emit('step/start', 9, { step: 1 })
  emit('assistant/attempt', 10, {})
  assert.equal(fold(events).latestInput, null)
  end(11, 19)
  start(12, 20)
  emit('compaction/summary', 13, { usage: { inputTokens: 900000, cacheReadTokens: 15, outputTokens: 50 } })
  emit('step/start', 14, { step: 1 })
  response(15, [text('latest')], { inputTokens: 10, cacheReadTokens: 0, outputTokens: 2 })
  end(16, 20)
  const f = fold(events)
  assert.deepEqual([f.latestInput, f.peakInput, f.peakTurn, f.peakStep], [10, 852708, 18, 55])
  assert.deepEqual(f.turns.map(t => [t.cacheRead, t.peakInput, t.peakStep]), [
    [850966, 852708, 55], [null, null, null], [15, 10, 1],
  ])
  assert.deepEqual(f.timeline.map(s => s.cacheRead), [850896, 70, null, 0])
  assert.equal(f.cacheRead, 850981)
  assert.equal(f.uncached, 901832)
  assert.equal(f.cacheWrite, 20)
  assert.equal(f.input, f.cacheRead + f.cacheWrite + f.uncached)
})

test('inherited usage and assistant replacements do not create a peak or inflate cache reads', () => {
  const { events, start, end, emit, response } = log()
  const inherited = response(1, [text('old')], usage)
  emit('session/end-seed', 2, { inherited: true })
  start(3, 5)
  response(4, [text('new')], { inputTokens: 1, outputTokens: 2, cacheWriteTokens: 3 })
  emit('assistant/message', 5, { usage, message: { content: [text('edit')] } }, replace(inherited))
  end(6, 5)
  const f = fold(events)
  assert.deepEqual([f.latestInput, f.peakInput, f.peakTurn, f.cacheRead, f.uncached], [4, 4, 5, null, 1])
})

test('turn monitor measures ordinary steps, including zero reads, and tracks separate context events', () => {
  const { events, start, end, emit, response } = log()
  start(1, 14)
  emit('compaction/summary', 2, { usage })
  emit('step/start', 3, { step: 1 })
  response(4, [text('first')], { inputTokens: 10, cacheReadTokens: 90, outputTokens: 1 })
  emit('compaction/prune', 5, {})
  emit('compaction/end', 6, { error: 'private' })
  emit('step/start', 7, { step: 2 })
  response(8, [text('second')], { inputTokens: 30, outputTokens: 1, totalTokens: 31 })
  emit('step/start', 9, { step: 3 })
  emit('assistant/attempt', 10, { step: 3 })
  end(11, 14, 'aborted')
  const [t] = fold(events).turns
  assert.deepEqual(t.monitor, {
    steps: 3, reported: 2, first: 100, last: 30, growth: -70, perStep: 45,
    failures: 1, prunes: 1, status: 'aborted',
  })
  assert.equal(t.compactions, 1)
  assert.equal(t.compactionsThrough, 1)
  assert.equal(t.cacheRead, 160)
  assert.doesNotMatch(JSON.stringify(t), /private/)
})

test('monitor excludes inheritance and replacements, retains missing steps and handles multiple calls per step', () => {
  const { events, start, end, emit, response } = log()
  const seq = response(1, [text('past')], usage)
  emit('session/end-seed', 2, { inherited: true })
  start(3, 5)
  emit('step/start', 4, { step: 1 })
  emit('assistant/message', 5, { usage, message: { content: [text('edit')] } }, replace(seq))
  emit('assistant/attempt', 6, { step: 1 })
  end(7, 5, 'aborted')
  start(8, 6)
  emit('step/start', 9, { step: 1 })
  response(10, [text('a')], usage)
  response(11, [text('b')], { inputTokens: 5, cacheReadTokens: 120, outputTokens: 1 })
  const [a, b] = fold(events, 12).turns.map(t => t.monitor)
  assert.deepEqual([a.steps, a.reported, a.first, a.growth, a.perStep], [1, 0, null, null, null])
  assert.deepEqual([b.steps, b.reported, b.first, b.last, b.growth, b.perStep], [1, 1, 100, 125, 25, 190])
})

test('handoff history counts summaries between turns and replays only ordinary inputs', () => {
  const { events, start, end, emit, response } = log()
  start(1)
  end(2)
  emit('compaction/summary', 3, { usage })
  start(4, 2)
  emit('step/start', 5, { step: 1 })
  emit('compaction/end', 6, { error: 'failed' })
  emit('compaction/summary', 7, { usage })
  response(8, [text('answer')], usage)
  end(9, 2)
  const f = fold(events)
  assert.deepEqual(f.turns.map(t => [t.compactions, t.compactionsThrough]), [[0, 0], [1, 2]])
  assert.equal(f.timeline[0].ordinaryInput, 100)
  assert.equal(f.timeline[0].input, 200)
  assert.equal(f.turns[1].monitor.failures, 1)
})
