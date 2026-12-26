import { createHash } from 'node:crypto'

const shell = /^(?:bash|pwsh)(?:_persistent)?$/
const search =
  /^(?:web_search|search_web|brave_web_search|tavily_search|web_search_exa|google_search|bing_search|duckduckgo_search)$/
const fetchTool = /^(?:web_fetch|fetch_url|browser_navigate|browser_open|open_url|playwright_navigate)$/
const readTool = /^(?:read|read_image|grep|glob|read_file|list_directory|search_files)$/
const knownErrors = new Set([
  'INVALID_ARGS',
  'UNKNOWN_TOOL',
  'TIMEOUT',
  'TOOL_TIMEOUT',
  'PERMISSION_DENIED',
  'ACCESS_DENIED',
  'TOOL_DENIED',
  'TOOL_CONTEXT_UNAVAILABLE',
  'RATE_LIMITED',
  'CONTEXT_LENGTH_EXCEEDED',
  'NETWORK_ERROR',
  'AUTHENTICATION_ERROR',
])
const ignoredErrors = new Set([
  'ABORTED',
  'ABORTED_BEFORE_DISPATCH',
  'TOOL_NOT_STARTED',
  'TOOL_OUTCOME_UNKNOWN',
])

function classify(name) {
  const [, server = '', method = name] = /^mcp__(.*?)__(.+)$/.exec(name) ?? []
  const memory = /(?:^|_)(?:memory|memories|mem0|narratingself|memora|memgraph)(?:_|$)/.test(
    `${server}_${method}`,
  )
  if (
    memory &&
    /(?:^|_)(?:search|find|query|recall|retrieve|recallable|read|get|open|lookup|browse|list|fetch|ask)(?:_|$)/.test(
      method,
    )
  )
    return 'memory'
  if (
    search.test(method) ||
    (/^(?:tavily|brave|exa|google|bing|duckduckgo|searxng)$/.test(server) && method === 'search')
  )
    return 'search'
  if (fetchTool.test(method) || (method === 'fetch' && server)) return 'fetch'
  if (shell.test(name)) return 'shell'
  if (name === 'job_output') return 'job'
  if (readTool.test(method)) return 'read'
}

function argumentsOf(value) {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) return { ...value }
}

// Owner-only Runtime Cell diagnostics. Keep excerpts bounded, including multiline errors.
function clip(value, limit = 500) {
  if (typeof value !== 'string') return ''
  const clean = value.replace(/\x1b\[[0-9;]*m/g, '').trim()
  return clean.length <= limit ? clean : clean.slice(0, limit - 1) + '…'
}

function address(text) {
  if (typeof text !== 'string' || !/^https?:\/\//i.test(text)) return
  try {
    const url = new URL(text)
    return { site: url.host, path: clip(url.pathname + url.search + url.hash, 700) }
  } catch {
    return
  }
}

function describe(args, kind, raw) {
  if (!args) return clip(raw)
  if (kind === 'shell') return clip(args.command, 900)
  if (kind === 'fetch') return clip([args.method, args.url].filter(Boolean).join(' '))
  if (kind === 'search' || kind === 'memory') {
    const query = args.queries ?? args.query ?? args.q ?? args.text
    if (typeof query === 'string') return clip(query)
    if (Array.isArray(query)) return clip(query.join(' · '))
  }
  return clip(JSON.stringify(args))
}

function diagnostic(body) {
  const lines = body
    .split('[stderr]')
    .at(-1)
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(
      (x) =>
        x &&
        !/^\[(?:exit code:|status:|killed by signal:|timed out after|output truncated;|still running after)/.test(
          x,
        ) &&
        x !== '(no output)',
    )
  const key = lines.findLast((x) =>
    /fatal:|error\b|exception\b|denied|not found|failed|no such|失败|错误|拒绝/i.test(x),
  )
  return clip(key || lines.slice(-2).join('\n'))
}

// This is evidence from literal shell arguments, not a network monitor. In
// particular, echoed links, script strings and headers are not fetch results.
function shellLinks(command, add) {
  let verb = '',
    previous = ''
  for (const [word] of command.matchAll(
    /(?:--url=)?https?:\/\/[^\s;|'"`<>]+|[^\s;|&'"`<>]+|"[^"\n]*"|'[^'\n]*'|[;|&\n]/gi,
  )) {
    if (/^[;|&\n]$/.test(word)) {
      verb = previous = ''
      continue
    }
    const arg = word.replace(/^['"]|['"]$/g, '')
    if (!verb) verb = arg.split('/').at(-1).toLowerCase()
    else if (verb === 'git' || verb === 'gh') verb += ` ${arg}`
    const request =
      /^(?:curl|wget|git (?:clone|ls-remote|fetch|pull|push)|invoke-webrequest|invoke-restmethod)$/.test(verb)
    const option = /^(?:-H|--header|-e|--referer|-d|--data\S*|-o|--output|-x|--proxy|-u|--user)$/.test(
      previous,
    )
    if (
      verb === 'gh api' &&
      !option &&
      !previous.startsWith('-') &&
      /^(?:\/)?(?:repos|orgs|users|search|issues|graphql)(?:\/|\?|$)/.test(arg)
    )
      add('https://api.github.com/' + arg.replace(/^\//, ''), 'requested')
    for (const [url] of arg.matchAll(/https?:\/\/[^\s'"`<>\\]+/gi)) {
      add(url, request && !option && (arg === url || arg === `--url=${url}`) ? 'requested' : 'mentioned')
    }
    previous = arg
  }
}

function signature(tool, args) {
  // Sort property names but preserve array order and exact parameter values.
  try {
    const normalized = JSON.stringify(args, (_, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, value[key]]),
          )
        : value,
    )
    return createHash('sha256').update(tool).update('\0').update(normalized).digest('hex')
  } catch {
    return undefined
  }
}

function shellFailure(content, isJob) {
  const block = Array.isArray(content) && content.at(-1)
  if (block?.type !== 'text' || typeof block.text !== 'string') return
  const tail = block.text.slice(-256)
  if (isJob) {
    const code = /\n\[status: completed, exit code: (-?\d{1,10})\]$/.exec(tail)?.[1]
    return code && Number(code) !== 0 ? `exit ${code}` : undefined
  }
  if (/\n\[stopped: [^\n]*\](?:\n\[[^\n]*\])?$/.test(tail)) return
  if (/\n\[timed out after \d+ms\](?:\n\[[^\n]*\])?$/.test(tail)) return 'TIMEOUT'
  if (/\n\[killed by signal: SIG[A-Z]+\]$/.test(tail)) return 'SIGNAL'
  const code = /\n\[exit code: (-?\d{1,10})\]$/.exec(tail)?.[1]
  if (code && Number(code) !== 0) return `exit ${code}`
}

function failureCode(error, fallback) {
  if (Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599)
    return `HTTP ${error.status}`
  return knownErrors.has(error?.code) ? error.code : fallback
}

export function audit(events) {
  const result = { failures: [], network: [], searches: 0, memory: 0, repeats: [] }
  const pending = new Map(),
    groups = new Map(),
    jobs = new Map(),
    failedJobs = new Set()
  const first = events.findLastIndex((e) => e?.type === 'session/end-seed' && e.data?.inherited === true) + 1
  let turn = 0
  for (let i = first; i < events.length; i++) {
    const event = events[i]
    if (!event?.data) continue
    const { type, data } = event
    if (type === 'turn/start') turn = data.turn
    const when = { time: event.time, turn: data.turn ?? turn }
    const fail = (kind, tool, detail, request, reason) =>
      result.failures.push({ ...when, tool, kind, detail, request, reason })
    if (type === 'assistant/attempt') {
      const finish =
        Array.isArray(data.stream) &&
        data.stream.findLast((item) => item?.type === 'chunk' && item.chunk?.type === 'finish')?.chunk.reason
      if (finish?.kind === 'error')
        fail(
          'model',
          'model',
          failureCode(finish.failure, 'MODEL_ERROR'),
          undefined,
          clip(finish.failure?.message),
        )
    } else if (type === 'turn/end') {
      const reason = data.reason
      if (reason?.kind === 'error')
        fail(
          'turn',
          'turn',
          failureCode(reason.error, 'ERROR'),
          undefined,
          clip(reason.error?.message ?? reason.error),
        )
      if (['blocked', 'max-tokens', 'interrupted'].includes(reason?.kind)) fail('turn', 'turn', reason.kind)
      pending.clear()
    } else if (type === 'tool/call' || type === 'tool/ptc-dispatch-start') {
      const id = type === 'tool/call' ? `call:${data.callId}` : `ptc:${data.subCallId}`
      const tool =
        typeof data.name === 'string' && /^[a-zA-Z0-9_.-]{1,128}$/.test(data.name) ? data.name : 'unknown'
      const kind = classify(tool.toLowerCase().replaceAll('-', '_'))
      if (kind === 'search') result.searches++
      if (kind === 'memory') result.memory++
      const args = argumentsOf(data.arguments)
      const call = { ...when, tool, kind, request: describe(args, kind, data.arguments), rows: [] }
      pending.set(id, call)
      const track = (target = {}) => {
        const row = { ...when, tool, kind, request: call.request, status: 'requested', ...target }
        result.network.push(row)
        call.rows.push(row)
      }
      if (kind === 'search' || kind === 'memory') track()
      if (kind === 'fetch') track(address(args?.url))
      if (!args || !kind) continue
      if (kind === 'job') {
        if (typeof args.job_id === 'string') {
          call.job = args.job_id
          const origin = jobs.get(call.job)
          if (origin) Object.assign(call, origin)
        }
        continue
      }
      if (kind === 'shell') {
        if (typeof args.command !== 'string') continue
        shellLinks(args.command, (url, status) => {
          const target = address(url)
          if (target) track({ ...target, status })
        })
        if (
          !/^\s*(?:(?:ls|pwd|rg|grep|find|cat|head|tail|curl|wget|wc|stat|du|tree)|git\s+(?:status|log|show|diff|ls-files|ls-remote))(?:\s|$)/.test(
            args.command,
          ) ||
          /[;|&<>`\n]|\$\(/.test(args.command)
        )
          continue
        delete args.description
        delete args.justification
      }
      if (Object.keys(args).length === 0) continue
      const key = signature(tool, args)
      if (!key) continue
      const group = groups.get(key)
      if (!group) groups.set(key, { ...when, tool, count: 1 })
      else group.count++
    } else if (type === 'tool/result' || type === 'tool/ptc-dispatch') {
      if (event.surfaceOp?.op === 'replace') continue
      const msg = type === 'tool/result' ? data.message : data
      const id =
        type === 'tool/result' ? `call:${msg?.source?.callId ?? msg?.toolCallId}` : `ptc:${data.subCallId}`
      const call = pending.get(id)
      if (!call) continue
      pending.delete(id)
      if (ignoredErrors.has(data.error?.code)) {
        for (const row of call.rows) if (row.status !== 'mentioned') row.status = 'unknown'
        continue
      }
      const { tool, kind, request, rows } = call
      const http =
        kind === 'fetch' && Number.isInteger(data.meta?.statusCode) ? data.meta.statusCode : undefined
      const failed = msg?.isError === true || !!data.error || http >= 400
      if (!failed && !['shell', 'job', 'fetch', 'search', 'memory'].includes(kind)) continue
      const body = (Array.isArray(msg?.content) ? msg.content : [])
        .filter((x) => x?.type === 'text')
        .map((x) => x.text)
        .join('\n')
      const background =
        kind === 'shell' &&
        /(?:^started background job |moved to background job )([^\s\]]+)\]?$/.exec(body)?.[1]
      if (background) jobs.set(background, { request, rows })
      let detail
      if (failed) {
        detail = failureCode(data.error ?? { status: http }, 'TOOL_ERROR')
        fail(
          'tool',
          tool,
          detail,
          request,
          clip(data.error?.reason ?? data.error?.message) || diagnostic(body),
        )
      } else if (kind === 'shell' || call.job) {
        detail = shellFailure(msg?.content, kind === 'job')
        if (detail && !failedJobs.has(call.job)) {
          if (call.job) failedJobs.add(call.job)
          fail('shell', tool, detail, request, diagnostic(body))
        }
      }
      for (const row of rows) {
        if (kind === 'shell' || kind === 'job') {
          // A whole pipeline's exit is not an HTTP receipt for every URL.
          row.outcome = detail || (background || /\[status: running\]$/.test(body) ? 'running' : 'returned')
          row.result = detail ? clip(data.error?.reason) || diagnostic(body) : clip(body, 320)
          continue
        }
        row.status = failed ? 'failed' : 'succeeded'
        row.http = http
        const payload =
          kind === 'fetch'
            ? body.replace(/^Fetched [^\n]+ \(HTTP \d+\)\s+External web content follows[^\n]*\s+/, '')
            : body
        row.result = clip(data.error?.reason || data.meta?.answer || payload, 420)
        row.truncated = data.meta?.truncated === true
        if (kind === 'fetch') {
          const final = address(data.meta?.url)
          if (final && (final.site !== row.site || final.path !== row.path))
            row.destination = final.site + final.path
        }
        if (kind === 'search' && Array.isArray(data.meta?.sources)) {
          row.count = data.meta.sources.length
          row.sources = data.meta.sources
            .slice(0, 8)
            .map((x) => clip([x?.title, x?.url, x?.snippet].filter(Boolean).join(' · '), 280))
        }
      }
    }
  }
  for (const group of groups.values()) if (group.count > 1) result.repeats.push(group)
  return result
}
