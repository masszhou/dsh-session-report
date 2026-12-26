const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null)
const list = (value) => (Array.isArray(value) ? value : [])
const text = (value) => (typeof value === 'string' ? value : '')
const units = (value) => Math.ceil(text(value).length / 4)

function counters() {
  return {
    start: 0,
    end: 0,
    activeMs: 0,
    input: null,
    output: null,
    cacheRead: null,
    peakInput: null,
    peakStep: null,
    reasoning: null,
    answer: null,
    args: null,
    tools: 0,
    compactions: 0,
  }
}

function add(target, key, amount) {
  if (target && amount != null) target[key] = (target[key] ?? 0) + amount
}

// A step can have no usage (e.g. an aborted attempt), or several responses.
// Aggregate ordinary model calls only. A compaction is not a step.
function turnMonitor() {
  const started = new Set()
  const sampled = new Set()
  const unknownReads = new Set()
  let reads = 0
  let first = null
  let last = null
  let prunes = 0
  let failures = 0
  const mark = (id) => {
    if (id != null) started.add(id)
  }
  return {
    observe(event, step) {
      const { type, data } = event
      if (type === 'compaction/prune') prunes++
      if (type === 'compaction/end' && data.error) failures++
      if (type === 'step/start' || type === 'assistant/attempt') mark(data.step)
      if (type !== 'assistant/message' || event.surfaceOp?.op === 'replace') return
      const id = step?.step ?? data.step ?? event.seq
      mark(id)
      const sample = usageCounts(data.usage)
      if (!sample) return
      const { input, output, read } = sample
      sampled.add(id)
      first ??= input
      last = input
      // Some providers omit zero cache counters. Require an exact total to infer zero.
      if (read == null && data.usage.totalTokens !== input + output) unknownReads.add(id)
      reads += read ?? 0
    },
    finish(status) {
      const reported = sampled.size
      return {
        steps: started.size,
        reported,
        first,
        last,
        growth: first == null ? null : last - first,
        perStep: reported && !unknownReads.size ? Math.round(reads / reported) : null,
        prunes,
        failures,
        status,
      }
    },
  }
}

// DSH's three input buckets are disjoint. Never add totalTokens or
// reasoningTokens on top of them and outputTokens.
export function usageCounts(usage) {
  const uncached = count(usage?.inputTokens)
  const read = count(usage?.cacheReadTokens)
  const write = count(usage?.cacheWriteTokens)
  const input = uncached == null ? null : uncached + (read ?? 0) + (write ?? 0)
  const output = count(usage?.outputTokens)
  return input == null || output == null ? null : { input, output, uncached, read, write }
}

function recordUsage(total, turn, usage, summary, step, stepNumber) {
  const sample = usageCounts(usage)
  if (!sample) return
  const { input, output, uncached, read, write } = sample
  for (const target of [total, turn, step]) {
    add(target, 'input', input)
    add(target, 'output', output)
    add(target, 'cacheRead', read)
    if (target && !summary && (target.peakInput == null || input > target.peakInput)) {
      target.peakInput = input
      target.peakStep = step?.step ?? stepNumber ?? null
      if (target === total) total.peakTurn = turn?.n ?? null
    }
  }
  add(total, 'uncached', uncached)
  add(total, 'cacheWrite', write)
  if (summary) add(total, 'compactionTokens', input + output)
  else {
    add(step, 'ordinaryInput', input)
    total.latestInput = input
    total.usageSamples++
  }
}

function blockSize(block) {
  switch (block?.type) {
    case 'text':
    case 'reasoning':
      return units(block.text) + 4
    case 'tool-call':
      return units(block.name) + units(block.arguments) + 4
    default:
      return units(JSON.stringify(block)) + 4
  }
}

function recordGeneration(total, turn, data, step) {
  let reasoning = null
  let answer = 0
  let args = 0
  for (const block of list(data.message?.content)) {
    if (block?.type === 'text' && text(block.text).trim()) answer += blockSize(block)
    if (block?.type === 'reasoning' && block.text) reasoning = (reasoning ?? 0) + blockSize(block)
    if (block?.type === 'tool-call') args += blockSize(block)
  }
  const reported = count(data.usage?.reasoningTokens)
  if (reported != null) reasoning = Math.min(reported, count(data.usage.outputTokens) ?? reported)
  for (const target of [total, turn, step]) {
    add(target, 'answer', answer)
    add(target, 'args', args)
    add(target, 'reasoning', reasoning)
  }
  if (!data.interrupted && answer && !args) total.replies++
}

const messages = new Set([
  'system/message',
  'developer/message',
  'user/message',
  'assistant/message',
  'tool/result',
])

// Snapshot the active inputs before each response. Keep all contributions of
// a mixed message together so a replacement removes them in one operation.
function inputSurface() {
  const surface = []
  const skillCalls = new Set()
  const sums = { prompt: 0, schemas: 0, human: 0, assistant: 0, injected: 0, skills: 0, calls: 0 }
  let valid = true
  function adjust(node, sign) {
    for (const [key, size] of Object.entries(node.parts)) sums[key] += sign * size
  }
  function measure(event) {
    const message = event.type === 'user/message' ? event.data : event.data.message
    const blocks = list(message?.content)
    const source = message?.source?.kind
    if (event.type === 'system/message') {
      const body = blocks
        .map((block) => text(block?.text).trim())
        .filter(Boolean)
        .join('\n\n')
      return { prompt: body ? units(body) + 4 : 0 }
    }
    if (event.type === 'assistant/message') {
      let assistant = 0
      let calls = 0
      for (const block of blocks) {
        if (block?.type === 'text' && text(block.text).trim()) assistant += blockSize(block)
        if (block?.type === 'tool-call') {
          if (block.name === 'skill' && block.id) skillCalls.add(block.id)
          calls += blockSize(block)
        }
      }
      // Apply the same message framing as user text, once per non-empty reply.
      return { assistant: assistant ? assistant + 4 : 0, calls }
    }
    let key = 'injected'
    if (event.type === 'tool/result') {
      const id = message?.source?.callId ?? message?.toolCallId
      key = skillCalls.has(id) && !message?.isError ? 'skills' : 'calls'
    } else if (source === 'skill-invocation' || source === 'skill-catalog') key = 'skills'
    else if (event.type === 'user/message' && source === 'user') key = 'human'
    return { [key]: blocks.length ? blocks.reduce((sum, block) => sum + blockSize(block), 4) : 0 }
  }
  return {
    snapshot() {
      return valid && (surface.length || sums.schemas) ? { ...sums } : null
    },
    append(event) {
      if (!valid) return
      if (event.type === 'request/header') {
        const tools = list(event.data.header?.tools)
        sums.schemas = tools.length ? units(JSON.stringify(tools)) + 4 : 0
      }
      if (event.type === 'tool/call' && event.data.name === 'skill' && event.data.callId)
        skillCalls.add(event.data.callId)
      if (!messages.has(event.type)) return
      const node = { seq: event.seq, parts: measure(event) }
      const op = event.surfaceOp
      if (op?.op === 'replace') {
        const start = surface.findIndex((x) => x.seq === op.startSeq)
        const end = surface.findIndex((x) => x.seq === op.endSeq)
        if (start < 0 || end < start) {
          valid = false
          return
        }
        for (const prev of surface.splice(start, end - start + 1, node)) adjust(prev, -1)
      } else surface.push(node)
      adjust(node, 1)
    },
  }
}

function gitCommit(data) {
  if (data.name !== 'bash') return false
  let args = data.arguments
  if (typeof args === 'string') {
    try {
      args = JSON.parse(args)
    } catch {
      return false
    }
  }
  return /(?:^|[;&|\n])[ \t]*git[ \t]+(?:-[Cc][ \t]+(?:"[^"\n]*"|'[^'\n]*'|[^\s'";&|]+)[ \t]+)*commit(?:\s|$)/.test(
    text(args?.command),
  )
}

// Require Git's success summary in the paired result. Merely invoking a
// command (including --dry-run or a background job acknowledgement) is not proof.
function recordCommit(hashes, result) {
  if (!result || result.isError) return
  const body = list(result.content)
    .map((block) => text(block?.text))
    .join('\n')
  if (
    /^\[(?:exit code: (?!0\])|timed out after |stopped: |killed by signal: |still running after |sandbox: )/m.test(
      body,
    )
  )
    return
  for (const match of body.matchAll(
    /^\[(?:\S+|detached HEAD)(?: \(root-commit\))? ([a-f0-9]{4,64})\](?: |$)/gm,
  )) {
    hashes.add(match[1])
  }
}

/** Fold a sequence-ordered DSH log. Pass the observation time for an open turn. */
export function fold(events, now = Date.now()) {
  const total = {
    ...counters(),
    turns: [],
    timeline: [],
    uncached: null,
    cacheWrite: null,
    latestInput: null,
    peakTurn: null,
    replies: 0,
    commits: 0,
    artifacts: 0,
    system: null,
    context: null,
    steps: 0,
    usageSamples: 0,
    compactionTokens: null,
  }
  const boundary = events.findLastIndex((e) => e.type === 'session/end-seed' && e.data.inherited === true)
  const pendingCommits = new Set()
  const hashes = new Set()
  const paths = new Set()
  let turn, step, monitor
  function closeStep(at) {
    if (!step) return
    step.end = Math.max(step.start, at)
    step.activeMs = step.end - step.start
    step = undefined
  }
  const surface = inputSurface()
  for (let i = 0; i <= boundary; i++) surface.append(events[i])
  function close(at, status = 'open') {
    if (!turn) return
    closeStep(at)
    turn.compactionsThrough = total.compactions
    turn.monitor = monitor.finish(status)
    monitor = undefined
    turn.end = Math.max(turn.start, at)
    turn.activeMs = turn.end - turn.start
    total.activeMs += turn.activeMs
    total.end = turn.end
    pendingCommits.clear()
    turn = undefined
  }
  for (let i = boundary + 1; i < events.length; i++) {
    const { type, data, time, surfaceOp } = events[i]
    if ((type === 'assistant/message' || type === 'assistant/attempt') && surfaceOp?.op !== 'replace') {
      const mix = surface.snapshot()
      // Do not compare the latest mix with usage from an earlier request.
      total.latestInput = null
      total.contextMix = mix
      total.system = mix?.prompt ?? null
      total.context = mix ? Object.values(mix).reduce((a, b) => a + b, 0) : null
      if (turn) turn.contextMix = mix
      if (step) step.contextMix = mix
    }
    surface.append(events[i])
    monitor?.observe(events[i], step)
    switch (type) {
      case 'turn/start':
        if (turn) close(events[i - 1].time)
        monitor = turnMonitor()
        turn = { ...counters(), n: data.turn, start: time }
        if (!total.turns.length) total.start = time
        total.turns.push(turn)
        break
      case 'step/start':
        if (!turn) break
        closeStep(time)
        step = { ...counters(), n: total.timeline.length + 1, turn: turn.n, step: data.step, start: time }
        total.timeline.push(step)
        break
      case 'step/end':
        if (step?.step === data.step) closeStep(time)
        break
      case 'turn/end':
        if (turn?.n === data.turn) close(time, data.reason?.kind === 'aborted' ? 'aborted' : 'ended')
        break
      case 'session/end-seed':
        if (turn) close(events[i - 1].time)
        break
      case 'assistant/message':
        if (surfaceOp?.op === 'replace') break
        total.steps++
        recordUsage(total, turn, data.usage, false, step, data.step)
        recordGeneration(total, turn, data, step)
        break
      case 'compaction/summary':
        total.compactions++
        if (turn) turn.compactions++
        if (step) step.compactions++
        recordUsage(total, turn, data.usage, true, step)
        break
      case 'deliverables/presented':
        for (const file of list(data.files)) {
          if (text(file?.path)) paths.add(file.path)
        }
        break
      case 'tool/call':
      case 'tool/ptc-dispatch-start':
        total.tools++
        if (turn) turn.tools++
        if (step) step.tools++
        if (type === 'tool/call' && gitCommit(data)) pendingCommits.add(data.callId)
        break
      case 'tool/result': {
        if (surfaceOp?.op === 'replace') break
        const id = data.message?.toolCallId
        if (pendingCommits.delete(id) && !data.error) recordCommit(hashes, data.message)
        break
      }
      case 'tool/ptc-dispatch':
        if (!data.error && gitCommit(data)) recordCommit(hashes, data)
        break
    }
  }
  if (turn) close(Math.max(now, events.at(-1).time))
  total.commits = hashes.size
  total.artifacts = paths.size
  return total
}
