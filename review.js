import { createHash } from 'node:crypto'
import { constants, lstat, open, readdir } from 'node:fs/promises'
import { join } from 'node:path'

// Legacy reviews are read-only. Keep the 0.1 format and its display filters.
const dimensions = ['context', 'progress', 'alignment', 'redundancy', 'interference', 'transfer', 'knowledge']
const metrics = [
  'turns',
  'steps',
  'activeMs',
  'tokens',
  'input',
  'output',
  'cacheRead',
  'usageSamples',
  'reasoning',
  'answer',
  'args',
  'system',
  'context',
  'toolCalls',
  'compactions',
  'replies',
  'commits',
  'artifacts',
  'trackedGoals',
  'completedGoals',
  'searches',
  'memory',
  'repeatGroups',
  'failures',
  'toolFailures',
  'shellFailures',
  'modelFailures',
  'turnFailures',
]

function failure(code) {
  return Object.assign(new Error(code), { code })
}

function numericFacts(values) {
  return Object.fromEntries(metrics.map((key) => [key, Number.isFinite(values[key]) ? values[key] : null]))
}

function redact(text) {
  return text
    .replace(/(?![\r\n\t])[\p{Cc}\p{Cf}]/gu, '')
    .replace(/-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]*PRIVATE KEY-----|$)/gi, '[key]')
    .replace(/\b(?:https?|ssh|ftp|postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?):\/\/[^\s]+/gi, '[url]')
    .replace(/\b(?:bearer|basic|ssh-rsa|ssh-ed25519)\s+[^\s,;]+/gi, '[credential]')
    .replace(
      /(?:api[ _-]?key|token|password|passphrase|passwd|private[ _-]?key|secret(?:[ _-](?:access[ _-])?key(?:[ _-]base)?)?|authorization|cookie|密码|密钥|令牌)["']?\s*(?:[:=：]|\bis\b|是)\s*[^\r\n]*/gi,
      '[credential]',
    )
    .replace(/--(?:api-key|token|password|secret|auth)\s+[^\r\n]*/gi, '[credential]')
    .replace(
      /\b(?:sk-[\w-]{8,}|gh[pousr]_[\w-]+|github_pat_[\w-]+|xox[baprs]-[\w-]+|AIza[\w-]{20,}|[sr]k_(?:live|test)_[\w-]+|glpat-[\w-]+|npm_[\w-]{8,}|AKIA[A-Z\d]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/g,
      '[credential]',
    )
    .replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function interpretation(obj) {
  const { goalCount, mistakes, sections } = obj
  if (goalCount !== null && (!Number.isSafeInteger(goalCount) || goalCount < 0))
    throw failure('INVALID_REVIEW')
  function sentence(text) {
    if (typeof text !== 'string' || text.length > 240) throw failure('INVALID_REVIEW')
    const value = redact(text).slice(0, 240).trimEnd()
    if (!value) throw failure('INVALID_REVIEW')
    return value
  }
  return {
    goalCount,
    mistakes: sentence(mistakes),
    sections: Object.fromEntries(dimensions.map((key) => [key, sentence(sections?.[key])])),
  }
}

// Some Responses adapters turn an omitted effort into an unsupported wire value of "none".
function reviewControls(_, info) {
  const available = info.reasoning?.efforts?.map((item) => item.id) ?? []
  const preferred = info.reasoning?.defaultEffort
  const effort = [preferred, 'low', 'medium', 'high'].find(
    (id) => id && id !== 'off' && id !== 'none' && available.includes(id),
  )
  return {
    maxTokens: Math.min(info.defaultMaxTokens ?? 4096, 4096),
    ...(effort ? { reasoningEffort: effort } : {}),
  }
}

// Only a bounded category leaves the Host. Provider messages can contain request data.
function providerError(error) {
  const status = error?.status
  const code = error?.code
  if (
    status === 401 ||
    status === 403 ||
    ['AUTHENTICATION_ERROR', 'NO_CREDENTIALS', 'INVALID_API_KEY', 'NO_API_KEY'].includes(code)
  )
    return 'REVIEW_AUTH'
  if (status === 429 || code === 'RATE_LIMITED') return 'REVIEW_RATE_LIMIT'
  if (status === 408 || status === 504 || code === 'TIMEOUT' || error?.name === 'TimeoutError')
    return 'REVIEW_TIMEOUT'
  if (
    code === 'UNSUPPORTED_REASONING_EFFORT' ||
    (typeof error?.message === 'string' && /reasoning[._ ]?effort/i.test(error.message))
  )
    return 'REVIEW_EFFORT'
  if (code === 'INVALID_REQUEST' || code === 'UNSUPPORTED_OPTION' || (status >= 400 && status < 500))
    return 'REVIEW_REJECTED'
  if (status >= 500 || code === 'NETWORK_ERROR') return 'REVIEW_PROVIDER'
  return 'REVIEW_FAILED'
}

function cancelledCode(signal) {
  return signal.reason?.name === 'TimeoutError' ? 'REVIEW_TIMEOUT' : 'REVIEW_FAILED'
}

export async function request(llm, provider, model, text, signal, meter) {
  let deltas = '',
    blocks = '',
    finish
  const messages = [{ role: 'user', content: [{ type: 'text', text }] }]
  try {
    const prepared = await llm.prepareCall?.({ provider, model }, signal, reviewControls)
    signal.throwIfAborted()
    const config = prepared?.config ?? { provider, model, maxTokens: 4096 }
    const record = meter?.()
    for await (const chunk of (prepared ?? llm).stream({
      ...config,
      messages,
      signal,
      purpose: 'session-report',
    })) {
      signal.throwIfAborted()
      if (
        finish ||
        chunk.type === 'tool-call-delta' ||
        chunk.blockType === 'tool-call' ||
        chunk.block?.type === 'tool-call'
      )
        throw failure('REVIEW_FAILED')
      if (chunk.type === 'usage') record?.(chunk.usage)
      if (chunk.type === 'text-delta') deltas += chunk.text
      if (chunk.type === 'block-end' && chunk.block.type === 'text') blocks += chunk.block.text
      if (chunk.type === 'finish') finish = chunk.reason
      if (deltas.length > 16_384 || blocks.length > 16_384) throw failure('REVIEW_TRUNCATED')
    }
  } catch (error) {
    throw failure(signal.aborted ? cancelledCode(signal) : providerError(error))
  }
  if (finish?.kind === 'max-tokens') throw failure('REVIEW_TRUNCATED')
  if (finish?.kind !== 'stop') throw failure(providerError(finish?.failure))
  const summary = (blocks || deltas).trim()
  if (!summary) throw failure('INVALID_REVIEW')
  return summary
}

async function directory(root, sessionId) {
  const dir = join(root, createHash('sha256').update(sessionId).digest('hex'))
  if (!(await lstat(root)).isDirectory()) throw failure('STORAGE_FAILED')
  if (!(await lstat(dir)).isDirectory()) throw failure('STORAGE_FAILED')
  return dir
}

export async function readHistory(root, sessionId) {
  try {
    const dir = await directory(root, sessionId)
    const records = []
    for (const name of await readdir(dir)) {
      if (!/^[\da-f-]{36}\.json$/.test(name)) continue
      const file = await open(
        join(dir, name),
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      )
      try {
        const info = await file.stat()
        if (!info.isFile() || info.size > 32_768) throw failure('STORAGE_FAILED')
        const obj = JSON.parse(await file.readFile('utf8'))
        const { id, at, provider, model } = obj
        if (
          name !== id + '.json' ||
          !Number.isSafeInteger(at) ||
          typeof provider !== 'string' ||
          typeof model !== 'string'
        )
          throw failure('STORAGE_FAILED')
        records.push({ id, at, provider, model, facts: numericFacts(obj.facts), ...interpretation(obj) })
      } finally {
        await file.close()
      }
    }
    return records.sort((a, b) => a.at - b.at)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw failure('STORAGE_FAILED')
  }
}

async function catalog(llm, provider) {
  let timer
  try {
    const timeout = new Promise((resolve) => {
      timer = setTimeout(resolve, 6000, []).unref()
    })
    const models = await Promise.race([llm.listModels(provider), timeout])
    return models
      .filter((item) => !item.inputModalities || item.inputModalities.includes('text'))
      .map((item) => ({ provider, model: item.id }))
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

export async function models(llm) {
  if (!llm) return []
  return (await Promise.all(llm.listProviders().map(({ id }) => catalog(llm, id)))).flat()
}
