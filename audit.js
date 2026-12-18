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
const ignoredErrors = new Set(['ABORTED', 'ABORTED_BEFORE_DISPATCH', 'TOOL_NOT_STARTED', 'TOOL_OUTCOME_UNKNOWN'])

function classify(name) {
  const [, server = '', method = name] = /^mcp__(.*?)__(.+)$/.exec(name) ?? []
  const memory = /(?:^|_)(?:memory|memories|mem0|narratingself|memora|memgraph)(?:_|$)/.test(`${server}_${method}`)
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

// Keep only known static route components. Opaque identifiers, encoded segments,
// personal names, tokens and everything following a dynamic segment stay local.
const staticRoute =
  /^(?:v\d{1,2}|api|docs?|guide|help|reference|manual|index\.html|README\.md|about|en|zh|public|static|assets|images|search|repos|issues|pulls?|releases|commits|blob|raw|main|tree|src|wiki|packages|downloads?)$/
function address(text) {
  if (typeof text !== 'string' || !/^https?:\/\//i.test(text)) return
  let url
  try {
    url = new URL(text)
  } catch {
    return
  }
  const site = url.hostname.replace(/\.$/, '')
  if (!/^(?:[a-z0-9._-]{1,253}|\[[a-f0-9:]+\])$/.test(site)) return
  const labels = site
    .split('.')
    .map((label) =>
      /^(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|akia|eyj)|[a-z0-9_-]{40}/i.test(label) ? '[redacted]' : label,
    )
  const path = []
  for (const part of url.pathname.split('/')) {
    if (!part) continue
    if (!staticRoute.test(part) || path.length >= 6) {
      path.push('[redacted]')
      break
    }
    path.push(part)
  }
  return { site: labels.join('.'), path: `/${path.join('/')}` }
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
    else if (verb === 'git') verb += ` ${arg}`
    const request =
      /^(?:curl|wget|git (?:clone|ls-remote|fetch|pull|push)|invoke-webrequest|invoke-restmethod)$/.test(verb)
    const option = /^(?:-H|--header|-e|--referer|-d|--data\S*|-o|--output|-x|--proxy|-u|--user)$/.test(previous)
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
  if (Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599) return `HTTP ${error.status}`
  return knownErrors.has(error?.code) ? error.code : fallback
}

export function audit(events) {
  const result = { failures: [], network: [], searches: 0, memory: 0, repeats: [] }
  const pending = new Map(),
    groups = new Map(),
    failedJobs = new Set()
  const first = events.findLastIndex((e) => e?.type === 'session/end-seed' && e.data?.inherited === true) + 1
  let turn = 0
  for (let i = first; i < events.length; i++) {
    const event = events[i]
    if (!event?.data) continue
    const { type, data } = event
    if (type === 'turn/start') turn = data.turn
    const when = { time: event.time, turn: data.turn ?? turn }
    const fail = (kind, tool, detail) => result.failures.push({ ...when, tool, kind, detail })
    if (type === 'assistant/attempt') {
      const finish =
        Array.isArray(data.stream) &&
        data.stream.findLast((item) => item?.type === 'chunk' && item.chunk?.type === 'finish')?.chunk.reason
      if (finish?.kind === 'error') fail('model', 'model', failureCode(finish.failure, 'MODEL_ERROR'))
    } else if (type === 'turn/end') {
      const reason = data.reason
      if (reason?.kind === 'error') fail('turn', 'turn', failureCode(reason.error, 'ERROR'))
      if (['blocked', 'max-tokens', 'interrupted'].includes(reason?.kind)) fail('turn', 'turn', reason.kind)
      pending.clear()
    } else if (type === 'tool/call' || type === 'tool/ptc-dispatch-start') {
      const id = type === 'tool/call' ? `call:${data.callId}` : `ptc:${data.subCallId}`
      const tool =
        typeof data.name === 'string' && /^[a-zA-Z0-9_.-]{1,128}$/.test(data.name) ? data.name : 'unknown'
      const kind = classify(tool.toLowerCase().replaceAll('-', '_'))
      if (kind === 'search') result.searches++
      if (kind === 'memory') result.memory++
      const args = kind && argumentsOf(data.arguments)
      const call = { ...when, tool, kind }
      pending.set(id, call)
      if (!args) continue
      if (kind === 'job') {
        if (typeof args.job_id === 'string') call.job = args.job_id
        continue
      }
      if (kind === 'fetch') {
        const target = address(args.url)
        if (target) {
          call.request = { ...when, tool, ...target, status: 'requested' }
          result.network.push(call.request)
        }
      }
      if (kind === 'shell') {
        if (typeof args.command !== 'string') continue
        shellLinks(args.command, (url, status) => {
          const target = address(url)
          if (target) result.network.push({ ...when, tool, ...target, status })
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
      if (ignoredErrors.has(data.error?.code)) continue
      const { tool, kind, request } = call
      const http = kind === 'fetch' && data.meta?.statusCode
      const failed = msg?.isError === true || !!data.error || http >= 400
      if (failed) fail('tool', tool, failureCode(data.error ?? { status: http }, 'TOOL_ERROR'))
      else if (kind === 'shell' || (call.job && !failedJobs.has(call.job))) {
        const detail = shellFailure(msg?.content, kind === 'job')
        if (detail) {
          if (call.job) failedJobs.add(call.job)
          fail('shell', tool, detail)
        }
      }
      if (kind === 'fetch') {
        const target = address(data.meta?.url)
        const status = failed ? 'failed' : 'succeeded'
        if (target && (target.site !== request?.site || target.path !== request?.path)) {
          result.network.push({ ...when, tool, ...target, status })
        } else if (request) request.status = status
      } else if (kind === 'search' && Array.isArray(data.meta?.sources)) {
        for (const source of data.meta.sources) {
          const target = address(source?.url)
          if (target) result.network.push({ ...when, tool, ...target, status: 'mentioned' })
        }
      }
    }
  }
  for (const group of groups.values()) if (group.count > 1) result.repeats.push(group)
  return result
}
