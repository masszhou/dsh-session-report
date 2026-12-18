import test from 'node:test'
import assert from 'node:assert/strict'
import { audit } from '../audit.js'

const event = (type, data) => ({ type, data, time: 100 })
const log = (...events) => events.map((e, seq) => ({ ...e, seq, time: e.time + seq }))
const call = (callId, name, args) =>
  event('tool/call', { turn: 1, step: 1, callId, name, arguments: JSON.stringify(args) })
const result = (callId, text = '', meta, error) => ({
  ...event('tool/result', {
    turn: 1,
    step: 1,
    meta,
    error,
    message: {
      id: `result-${callId}`,
      role: 'tool',
      source: { kind: 'tool', callId },
      toolCallId: callId,
      isError: !!error,
      content: [{ type: 'text', text }],
    },
  }),
  surfaceOp: 'append',
})
const end = (kind) => event('turn/end', { turn: 1, reason: { kind } })

test('matches parallel calls, counts searches rather than URLs, distinguishes a redirect and search references', () => {
  const data = audit(
    log(
      call('constructor', 'web_fetch', {
        url: 'https://alice:private@example.org:8000/docs/guide?q=private#private',
      }),
      call('s', 'web_search', { queries: ['private', 'private2'] }),
      result('s', 'https://ignored.com', {
        sources: [{ url: 'https://result.test/api/v1/users/private?q=a', title: 'private' }],
      }),
      result('constructor', 'https://ignored.com', {
        url: 'https://new.test/api/v1',
        statusCode: 200,
        truncated: false,
      }),
      call('pending', 'web_fetch', { url: 'https://still.test/docs' }),
      call('f', 'web_fetch', { url: 'https://bad.test/' }),
      result('f', 'private', { statusCode: 404, url: 'https://bad.test/', truncated: false }),
    ),
  )
  assert.equal(data.searches, 1)
  assert.deepEqual(
    data.network.map((n) => [n.site, n.path, n.status]),
    [
      ['example.org', '/docs/guide', 'requested'],
      ['result.test', '/api/v1/[redacted]', 'mentioned'],
      ['new.test', '/api/v1', 'succeeded'],
      ['still.test', '/docs', 'requested'],
      ['bad.test', '/', 'failed'],
    ],
  )
  assert.deepEqual(data.failures, [{ time: 106, turn: 1, tool: 'web_fetch', kind: 'tool', detail: 'HTTP 404' }])
  assert.doesNotMatch(JSON.stringify(data), /private|alice|ignored|8000/)
})

test('sanitizes paths and credentials; never copies arbitrary error strings, model content or reasoning', () => {
  const data = audit(
    log(
      event('user/message', { content: [{ type: 'text', text: 'https://private.test' }] }),
      event('assistant/message', { message: { content: [{ type: 'reasoning', text: 'https://private.test' }] } }),
      call('f', 'web_fetch', {
        url: 'https://sk-privatekey.example.org/api/docs/%70rivate/private?next=https://private.test#private',
      }),
      result('f', 'private', undefined, { name: 'private', code: 'PRIVATE_TOKEN', reason: 'private' }),
      call('e', 'web_fetch', { url: 'file:///home/private' }),
      call('w', 'write', { content: 'https://private.test/' }),
      call('z', 'web_fetch', { url: 'https://u:private@ok.test/api/keys/private' }),
      result('z', 'private'),
    ),
  )
  assert.deepEqual(
    data.network.map((n) => [n.site, n.path, n.status]),
    [
      ['[redacted].example.org', '/api/docs/[redacted]', 'failed'],
      ['ok.test', '/api/[redacted]', 'succeeded'],
    ],
  )
  assert.equal(data.failures[0].detail, 'TOOL_ERROR')
  assert.doesNotMatch(JSON.stringify(data), /private/i)
})

test('does not present shell command strings or search results as successful visits', () => {
  const data = audit(
    log(
      call('curl', 'bash', {
        command: `curl -sS -H 'Referer: https://header.test/' 'https://host.test/doc?secret=1&token=2'; echo 'curl https://echo.test'`,
      }),
      result('curl', 'https://ignored.test'),
      call('git', 'bash', { command: 'git ls-remote https://git.test/private.git?x=1&next=https://secret.test/' }),
      result('git', 'oops\n[exit code: 128]'),
    ),
  )
  assert.deepEqual(
    data.network.map((n) => [n.site, n.status]),
    [
      ['header.test', 'mentioned'],
      ['host.test', 'requested'],
      ['echo.test', 'mentioned'],
      ['git.test', 'requested'],
    ],
  )
  assert.equal(data.failures[0].detail, 'exit 128')
  assert.doesNotMatch(JSON.stringify(data), /ignored|private|secret|token/)
})

test('distinguishes infrastructure failure, nonzero exit, timeout, model attempts and failed turn', () => {
  const data = audit(
    log(
      call('bash', 'bash', { command: 'x' }),
      result('bash', 'error\n[exit code: 7]'),
      call('pwsh', 'pwsh', { command: 'x' }),
      result('pwsh', 'x\n[timed out after 300ms]\n[killed by signal: SIGTERM]'),
      call('read', 'read', { file_path: 'x' }),
      result('read', 'x\n[exit code: 1]'),
      call('echo', 'bash', { command: 'echo' }),
      result('echo', '[exit code: 5]'),
      call('cancel', 'bash', {}),
      result('cancel', 'x\n[stopped: cancelled by the user]\n[killed by signal: SIGTERM]'),
      call('d', 'bash', {}),
      result('d', 'x\n[exit code: 1]', undefined, { code: 'INVALID_ARGS', name: 'ToolArgsError' }),
      event('assistant/attempt', {
        turn: 1,
        step: 2,
        stream: [
          { type: 'reasoning-chunks', texts: ['private'] },
          {
            type: 'chunk',
            time: 111,
            chunk: {
              type: 'finish',
              reason: { kind: 'error', failure: { status: 429, message: 'private', code: 'private' } },
            },
          },
        ],
      }),
      end('error'),
    ),
  )
  assert.deepEqual(
    data.failures.map((f) => [f.kind, f.detail]),
    [
      ['shell', 'exit 7'],
      ['shell', 'TIMEOUT'],
      ['tool', 'INVALID_ARGS'],
      ['model', 'HTTP 429'],
      ['turn', 'ERROR'],
    ],
  )
  assert.doesNotMatch(JSON.stringify(data), /private/)
})

test('counts a reported background shell failure once even when job status is read again', () => {
  const args = { job_id: 'private' }
  const data = audit(
    log(
      call('1', 'job_output', args),
      result('1', 'ok\n[status: running]'),
      call('2', 'job_output', args),
      result('2', 'oops\n[status: completed, exit code: 9]'),
      call('3', 'job_output', args),
      result('3', '(no new output)\n[status: completed, exit code: 9]'),
    ),
  )
  assert.deepEqual(data.failures, [{ time: 103, turn: 1, tool: 'job_output', kind: 'shell', detail: 'exit 9' }])
  assert.deepEqual(data.repeats, [])
})

test('ignores inherited calls, cancellation, fork repairs and replacements', () => {
  const data = audit(
    log(
      call('a', 'web_search', {}),
      event('session/end-seed', { inherited: true }),
      call('b', 'memory_search', { query: 'x' }),
      call('c', 'web_fetch', { url: 'https://parent.test' }),
      event('session/end-seed', { inherited: true }),
      result('c', '', undefined, { code: 'TOOL_OUTCOME_UNKNOWN' }),
      end('forked'),
      call('d', 'web_fetch', { url: 'https://live.test' }),
      result('d'),
      {
        ...result('d', 'error', undefined, { code: 'UNKNOWN_TOOL' }),
        surfaceOp: { op: 'replace', startSeq: 8, endSeq: 8 },
      },
      event('assistant/attempt', { stream: [] }),
      end('aborted'),
      event('session/end-seed', {}),
    ),
  )
  assert.equal(data.network.length, 1)
  assert.equal(data.network[0].site, 'live.test')
  assert.equal(data.searches + data.memory + data.failures.length, 0)
})

test('counts recognized MCP reads only, tracking repeated exploration by exact arguments across turns', () => {
  const data = audit(
    log(
      call('1', 'mcp__memory__search_nodes', { query: 'private' }),
      call('2', 'mcp__memory__read_graph', {}),
      call('3', 'mcp__memory__create_entities', {}),
      call('4', 'mcp__narratingself__search', { q: 'private' }),
      call('5', 'memory_recall', { q: 'private' }),
      call('6', 'mcp__other__search', { q: 'private' }),
      call('7', 'read', { file_path: 'private', offset: 1 }),
      call('8', 'read', { file_path: 'private', offset: 2 }),
      call('9', 'read', { offset: 1, file_path: 'private' }),
      call('10', 'write', { file_path: 'private' }),
      call('11', 'write', { file_path: 'private' }),
      call('12', 'bash', { command: 'git status', description: 'private' }),
      end('completed'),
      event('turn/start', { turn: 2 }),
      event('tool/call', { turn: 2, step: 1, callId: '13', name: 'bash', arguments: '{"command":"git status"}' }),
    ),
  )
  assert.equal(data.memory, 4)
  assert.equal(data.searches, 0)
  assert.deepEqual(data.repeats, [
    { turn: 1, time: 106, tool: 'read', count: 2 },
    { turn: 1, time: 111, tool: 'bash', count: 2 },
  ])
  assert.doesNotMatch(JSON.stringify(data), /private|git status/)
})

test('pairs nested PTC events independently, accepts frozen inputs and malformed argument JSON', () => {
  const nested = {
    rootCallId: 'c',
    parentCallId: 'c',
    subCallId: 'c:ptc:1',
    name: 'bash',
    arguments: Object.freeze({ command: 'git status', description: 'private' }),
  }
  const data = audit(
    log(
      event('turn/start', { turn: 7 }),
      event('tool/ptc-dispatch-start', nested),
      event('tool/ptc-dispatch', {
        ...nested,
        content: [{ type: 'text', text: 'oops\n[exit code: 1]' }],
        isError: false,
      }),
      event('tool/call', { turn: 7, step: 1, callId: 'broken', name: 'web_fetch', arguments: '{' }),
    ),
  )
  assert.deepEqual(data.failures, [{ time: 102, turn: 7, tool: 'bash', kind: 'shell', detail: 'exit 1' }])
  assert.deepEqual(data.network, [])
})
