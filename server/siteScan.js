import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { analyze } from './analysis/index.js'
import { AuditError, ChallengeError, createSession, MB, publicUrl, readBounded } from './network.js'
import { owns } from './metrics.js'
import { parseMap, indexVerdict, summarizeReport } from '../shared/siteReport.js'
import { mapLimit, mapBudget, pageBudget, batchSize, walkMaps } from '../shared/sitemapBatches.js'

export const limits = {
  maps: mapLimit,
  mapBytes: 5 * MB,
  xmlBytes: mapBudget,
  pages: 1000,
  pageBytes: pageBudget,
}
const sensitive =
  /^(?:access_token|token|api[_-]?key|key|authorization|password|secret|session(?:id)?|signature|x-amz-signature|email|auth)$/i
function scoped(value, origin) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return null
  try {
    const url = publicUrl(value)
    if (url.origin !== origin || [...url.searchParams.keys()].some((k) => sensitive.test(k))) return null
    return url.href
  } catch {
    return null
  }
}

async function mapContents(file) {
  if (file.status !== 200) throw new AuditError(`HTTP ${file.status}`)
  if (file.truncated) throw new AuditError('Tệp vượt ngân sách 5 MiB.')
  let { buffer } = file
  if (buffer[0] === 31 && buffer[1] === 139) {
    const decoded = await readBounded(Readable.from([buffer]), 'gzip', limits.mapBytes)
    if (decoded.truncated) throw new AuditError('XML giải nén vượt 5 MiB.')
    buffer = decoded.buffer
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
}
function stopOnPressure(status) {
  if (status === 429 || status === 503)
    throw new ChallengeError(`Máy chủ trả HTTP ${status}. Đã dừng để tránh gây quá tải.`)
}
function explain(error) {
  return error instanceof AuditError ? error.message : 'Không đọc được tài nguyên trong giới hạn quét.'
}

function mapRoots(start, policy) {
  const maps = policy.rules
    .getSitemaps()
    .slice(0, mapLimit)
    .map((url) => scoped(url, start.origin))
  if (/\.(?:xml|gz)$/i.test(start.pathname) || /\/sitemap[^/]*$/i.test(start.pathname))
    maps.unshift(start.href)
  maps.push(start.origin + '/sitemap.xml')
  return maps
}

// Every request, including client-submitted follow-up batches, is constrained
// to the same public origin and reuses the normal robots and DNS checks.
async function readMap(start, session, url, signal) {
  if (!scoped(url, start.origin)) throw new AuditError('Tệp XML nằm ngoài nguồn đã chọn.')
  try {
    const file = await session.get(url, {
      originOnly: start.origin,
      timeout: 12000,
      limit: limits.mapBytes,
      assets: true,
    })
    stopOnPressure(file.status)
    const text = await mapContents(file)
    let parsed
    try {
      parsed = parseMap(text)
    } catch (err) {
      throw new AuditError(err.message)
    }
    const { index, items } = parsed
    const result = {
      index,
      entries: [],
      bytes: Buffer.byteLength(text),
      count: items.length,
      duplicates: 0,
      ignored: 0,
      omitted: 0,
      limited: false,
    }
    const unique = new Set()
    for (const item of items) {
      const page = scoped(item?.loc, start.origin)
      if (!page) {
        result.ignored++
        continue
      }
      if (unique.has(page)) {
        if (!index) result.duplicates++
        continue
      }
      unique.add(page)
      if (result.entries.length >= (index ? mapLimit : limits.pages)) {
        if (!index) result.omitted++
        result.limited = true
        continue
      }
      result.entries.push({
        url: page,
        lastmod: typeof item.lastmod === 'string' ? item.lastmod.slice(0, 45) : '',
      })
    }
    return result
  } catch (err) {
    if (signal.aborted || err instanceof ChallengeError) throw err
    return { error: explain(err) }
  }
}
export function discoverMaps({ start, session, policy, limit, signal, emit }) {
  return walkMaps({
    roots: mapRoots(start, policy),
    limit,
    signal,
    emit,
    read: (url) => readMap(start, session, url, signal),
  })
}

// Resolve common redirects (HTTP to HTTPS and bare domain to www) without
// expanding the scan to unrelated hosts or downgrading HTTPS.
async function canonicalStart(start, session) {
  const original = await session.policy(start)
  const dest = publicUrl(original.response.url)
  if (
    dest.origin !== start.origin &&
    dest.protocol === 'https:' &&
    dest.hostname.replace(/^www\./, '') === start.hostname.replace(/^www\./, '')
  ) {
    const canonical = new URL(start.href)
    canonical.protocol = dest.protocol
    canonical.host = dest.host
    return { start: canonical, policy: await session.policy(canonical) }
  }
  return { start, policy: original }
}

// Index status is never inferred from a sitemap, traffic or an HTTP 200.
export function inspectionService(enabled, signal, env = process.env, request = fetch) {
  const siteUrl = env.GSC_PROPERTY,
    token = env.GSC_ACCESS_TOKEN
  let stopped = env.ENABLE_GSC_REPORTS !== 'true' || !siteUrl || !token ? 'Chưa cấu hình URL Inspection.' : ''
  return async (url) => {
    if (!enabled) return { status: 'unknown' }
    if (stopped || !owns(siteUrl, url))
      return { status: 'unknown', error: stopped || 'URL ngoài thuộc tính GSC.' }
    try {
      const res = await request('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ inspectionUrl: url, siteUrl, languageCode: 'vi-VN' }),
      })
      if (!res.ok) {
        const message = `URL Inspection trả HTTP ${res.status}.`
        if ([401, 403, 429].includes(res.status)) stopped = message
        return { status: 'unknown', error: message }
      }
      return indexVerdict((await res.json()).inspectionResult?.indexStatusResult)
    } catch {
      return { status: 'unknown', error: 'Chưa nhận được dữ liệu URL Inspection.' }
    }
  }
}

function summarize(item, file, robots) {
  const { status, url, headers, ttfb, protocol, tls, truncated, bytes, redirects, type } = file
  const transport = { http: status, finalUrl: url, redirects: redirects.length, ttfb }
  if (status !== 200 || !/html/i.test(type) || truncated) {
    return {
      ...transport,
      error:
        status !== 200 ? `HTTP ${status}` : truncated ? 'HTML vượt ngân sách 3 MiB.' : 'Không phải HTML.',
    }
  }
  const raw = { status, html: file.text, headers, ttfb, protocol, tls, truncated, bytes, redirects }
  const report = analyze({ url, requestedUrl: item.url, raw, files: { robots } })
  return { ...transport, ...summarizeReport(report, url, redirects.length > 0) }
}

// Each job lives in one isolated worker and shares a robots cache. Network
// concurrency is bounded per job; no Chromium or PSI requests per URL.
export async function scanWebsite(body, signal, emit, options = {}) {
  const input = publicUrl(body.url)
  if (!scoped(input.href, input.origin)) throw new AuditError('Không dùng URL chứa thông tin riêng tư.')
  const limit = body.limit ?? 500
  if (!Number.isInteger(limit) || limit < 1 || limit > limits.pages)
    throw new AuditError('Chọn từ 1 đến 1.000 URL.')
  const session = options.session ?? createSession(signal)
  const { start, policy } = await canonicalStart(input, session)
  const { pages, summary } = await discoverMaps({ start, session, policy, limit, signal, emit })
  emit({ type: 'plan', summary, count: pages.length })
  if (!pages.length)
    throw new AuditError(
      'Không tìm thấy URL cùng nguồn trong sitemap. Kiểm tra giao thức, www và đường dẫn XML.',
    )
  const result = await scanPages({
    start,
    pages,
    session,
    policy,
    signal,
    emit,
    inspect: options.inspect ?? inspectionService(body.inspect === true, signal),
    gap: options.gap,
  })
  emit({ type: 'done', ...result })
}

async function scanPages({
  start,
  pages,
  session,
  policy,
  signal,
  emit,
  inspect,
  gap = 450,
  deadline = Infinity,
  budget = limits.pageBytes,
}) {
  let next = 0,
    completed = 0,
    bytes = 0,
    stopped = false,
    errors = 0
  const robots = {
    text: policy.response.text,
    status: policy.response.status,
    url: policy.response.url,
    truncated: policy.response.truncated,
  }
  let nextTime = 0
  async function run() {
    while (next < pages.length && !stopped) {
      const startAt = Math.max(Date.now(), nextTime)
      nextTime = startAt + gap
      if (startAt > Date.now()) await delay(startAt - Date.now(), undefined, { signal })
      signal.throwIfAborted()
      if (stopped || next >= pages.length) return
      if (bytes >= budget || Date.now() >= deadline) {
        stopped = true
        return
      }
      const item = pages[next++]
      let row
      try {
        const file = await session.get(item.url, { originOnly: start.origin, limit: 3 * MB, timeout: 10000 })
        stopOnPressure(file.status)
        bytes += file.bytes
        row = summarize(item, file, robots)
      } catch (err) {
        if (signal.aborted || err instanceof ChallengeError) {
          stopped = true
          throw err
        }
        row = { error: explain(err) }
      }
      if (row.error) errors++
      const inspection = await inspect(item.url)
      signal.throwIfAborted()
      emit({ type: 'page', row: { ...item, ...row, inspection }, completed: ++completed })
    }
  }
  await Promise.all([run(), run()])
  return { completed, errors, limited: completed < pages.length, bytes }
}

// Stateless Netlify protocol. Each invocation reads one XML file or a small
// page batch. No cache, database, cookies, page contents or secrets in a cursor.
export async function siteBatch(body, signal, options = {}) {
  const start = publicUrl(body.url)
  if (!scoped(start.href, start.origin)) throw new AuditError('URL không được chứa thông tin riêng tư.')
  const inspect = body.inspect === true
  if (inspect && !options.inspectionAllowed)
    throw new AuditError('Chưa bật URL Inspection riêng cho website này. Bỏ chọn xác minh để chỉ quét HTML.')
  const session = options.session ?? createSession(signal)
  if (!body.phase) {
    const limit = body.limit ?? 500
    if (!Number.isInteger(limit) || limit < 1 || limit > limits.pages)
      throw new AuditError('Giới hạn phải từ 1 đến 1.000 URL.')
    const canonical = await canonicalStart(start, session)
    return {
      mode: 'batches',
      url: canonical.start.href,
      roots: mapRoots(canonical.start, canonical.policy),
      limit,
      inspect,
    }
  }
  if (body.phase === 'map') return readMap(start, session, body.map, signal)
  if (
    body.phase !== 'pages' ||
    !Array.isArray(body.urls) ||
    !body.urls.length ||
    body.urls.length > batchSize
  )
    throw new AuditError('Lô URL không hợp lệ.')
  const pages = body.urls.map((value) => {
    const url = scoped(value, start.origin)
    if (!url || url !== value) throw new AuditError('Mỗi trang phải cùng nguồn với website đã chọn.')
    return { url }
  })
  if (new Set(body.urls).size !== pages.length) throw new AuditError('Trùng URL trong cùng lô.')
  const deadline = Date.now() + 18000
  const budget =
    Number.isSafeInteger(body.budget) && body.budget > 0
      ? Math.min(limits.pageBytes, body.budget)
      : limits.pageBytes
  const policy = await session.policy(start)
  const rows = []
  const result = await scanPages({
    start,
    pages,
    session,
    policy,
    signal,
    deadline,
    budget,
    gap: options.gap,
    inspect: inspectionService(inspect, signal),
    emit: ({ row }) => rows.push(row),
  })
  const inspectionError = rows.find((row) => /HTTP (401|403|429)/.test(row.inspection?.error))?.inspection
    .error
  return { rows, bytes: result.bytes, inspectionError }
}
