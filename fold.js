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

// DSH's three input buckets are disjoint. Never add totalTokens or
// reasoningTokens on top of them and outputTokens.
function recordUsage(total, turn, usage, summary, step) {
  const uncached = count(usage?.inputTokens)
  const read = count(usage?.cacheReadTokens)
  const write = count(usage?.cacheWriteTokens)
  const input = uncached == null ? null : uncached + (read ?? 0) + (write ?? 0)
  const output = count(usage?.outputTokens)
  if (input == null || output == null) return
  for (const target of [total, turn, step]) {
    add(target, 'input', input)
    add(target, 'output', output)
  }
  add(total, 'cacheRead', read)
  if (summary) add(total, 'compactionTokens', input + output)
  else total.usageSamples++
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

// Rebuild the input to the last assistant message. A fork inherits a surface,
// not its parent's usage. Replacements span surface positions, not seq ranges.
function latestInput(events, total, before) {
  const surface = []
  let tools
  for (let i = 0; i < before; i++) {
    const event = events[i]
    if (event.type === 'request/header') tools = event.data.header?.tools
    if (!messages.has(event.type)) continue
    const op = event.surfaceOp
    if (op?.op === 'replace') {
      const start = surface.findIndex((node) => node.seq === op.startSeq)
      const end = surface.findIndex((node) => node.seq === op.endSeq)
      if (start < 0 || end < start) return
      surface.splice(start, end - start + 1, event)
    } else {
      surface.push(event)
    }
  }
  if (!surface.length) return
  total.context = list(tools).length ? units(JSON.stringify(tools)) + 4 : 0
  for (const event of surface) {
    const message = event.type === 'user/message' ? event.data : event.data.message
    const blocks = list(message?.content)
    if (event.type === 'system/message') {
      const body = blocks
        .map((block) => text(block?.text).trim())
        .filter(Boolean)
        .join('\n\n')
      const size = body ? units(body) + 4 : 0
      add(total, 'system', size)
      total.context += size
    } else if (blocks.length) {
      total.context += blocks.reduce((sum, block) => sum + blockSize(block), 4)
    }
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
  for (const match of body.matchAll(/^\[(?:\S+|detached HEAD)(?: \(root-commit\))? ([a-f0-9]{4,64})\](?: |$)/gm)) {
    hashes.add(match[1])
  }
}

/** Fold a sequence-ordered DSH log. Pass the observation time for an open turn. */
export function fold(events, now = Date.now()) {
  const total = {
    ...counters(),
    turns: [],
    timeline: [],
    cacheRead: null,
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
  let turn, step
  function closeStep(at) {
    if (!step) return
    step.end = Math.max(step.start, at)
    step.activeMs = step.end - step.start
    step = undefined
  }
  let lastResponse = -1
  function close(at) {
    if (!turn) return
    closeStep(at)
    turn.end = Math.max(turn.start, at)
    turn.activeMs = turn.end - turn.start
    total.activeMs += turn.activeMs
    total.end = turn.end
    pendingCommits.clear()
    turn = undefined
  }
  for (let i = boundary + 1; i < events.length; i++) {
    const { type, data, time, surfaceOp } = events[i]
    switch (type) {
      case 'turn/start':
        if (turn) close(events[i - 1].time)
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
        if (turn?.n === data.turn) close(time)
        break
      case 'session/end-seed':
        if (turn) close(events[i - 1].time)
        break
      case 'assistant/message':
        total.steps++
        lastResponse = i
        recordUsage(total, turn, data.usage, false, step)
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
  if (lastResponse >= 0) latestInput(events, total, lastResponse)
  total.commits = hashes.size
  total.artifacts = paths.size
  return total
}
