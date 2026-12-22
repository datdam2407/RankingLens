import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { analyze } from './analysis/index.js'
import { AuditError, ChallengeError, createSession, MB, publicUrl, readBounded } from './network.js'
import { owns } from './metrics.js'
import { parseMap, indexVerdict, summarizeReport } from '../shared/siteReport.js'

export const limits = { maps: 100, mapBytes: 5 * MB, xmlBytes: 40 * MB, pages: 1000, pageBytes: 250 * MB }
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

// Walk declared maps and sitemap indexes breadth first. Only <loc> directly
// attached to <url> is a page, not image/video metadata or arbitrary links.
export async function discoverMaps({ start, session, policy, limit, signal, emit }) {
  const origin = start.origin
  const seenMaps = new Set(),
    seenPages = new Set(),
    queue = [],
    pages = []
  const summary = { maps: 0, failures: 0, ignored: 0, duplicates: 0, omitted: 0, total: 0, limited: false }
  let bytes = 0
  function enqueue(target) {
    const url = scoped(target, origin)
    if (!url) {
      summary.ignored++
      return
    }
    if (seenMaps.has(url)) return
    if (seenMaps.size >= limits.maps) {
      summary.limited = true
      return
    }
    seenMaps.add(url)
    queue.push(url)
  }
  if (/\.(?:xml|gz)$/i.test(start.pathname) || /\/sitemap[^/]*$/i.test(start.pathname)) enqueue(start.href)
  for (const url of policy.rules.getSitemaps()) enqueue(url)
  enqueue(origin + '/sitemap.xml')
  for (const url of queue) {
    signal.throwIfAborted()
    if (bytes >= limits.xmlBytes) {
      summary.limited = true
      break
    }
    try {
      const file = await session.get(url, {
        originOnly: origin,
        timeout: 10000,
        limit: limits.mapBytes,
        assets: true,
      })
      stopOnPressure(file.status)
      const text = await mapContents(file)
      bytes += Buffer.byteLength(text)
      if (bytes > limits.xmlBytes) {
        summary.limited = true
        break
      }
      let parsed
      try {
        parsed = parseMap(text)
      } catch (err) {
        throw new AuditError(err.message)
      }
      const { index, items } = parsed
      for (const item of items) {
        if (index) {
          enqueue(item?.loc)
          continue
        }
        const page = scoped(item?.loc, origin)
        if (!page) {
          summary.ignored++
          continue
        }
        if (seenPages.has(page)) {
          summary.duplicates++
          continue
        }
        if (seenPages.size >= 100000) {
          summary.limited = true
          break
        }
        seenPages.add(page)
        if (pages.length >= limit) {
          summary.omitted++
          continue
        }
        pages.push({
          url: page,
          map: url,
          lastmod: typeof item?.lastmod === 'string' ? item.lastmod.slice(0, 45) : '',
        })
      }
      summary.maps++
      emit({ type: 'map', url, kind: index ? 'index' : 'pages', count: items.length })
    } catch (err) {
      if (err instanceof ChallengeError || signal.aborted) throw err
      summary.failures++
      emit({ type: 'map', url, error: explain(err) })
    }
  }
  summary.total = seenPages.size
  return { pages, summary }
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
// concurrency is bounded per job; no Chromium, PSI or paid requests per URL.
export async function scanWebsite(body, signal, emit, options = {}) {
  const start = publicUrl(body.url)
  if (!scoped(start.href, start.origin)) throw new AuditError('Không dùng URL chứa thông tin riêng tư.')
  const limit = body.limit ?? 500
  if (!Number.isInteger(limit) || limit < 1 || limit > limits.pages)
    throw new AuditError('Chọn từ 1 đến 1.000 URL.')
  const session = options.session ?? createSession(signal)
  const policy = await session.policy(start)
  const { pages, summary } = await discoverMaps({ start, session, policy, limit, signal, emit })
  const inspect = options.inspect ?? inspectionService(body.inspect === true, signal)
  emit({ type: 'plan', summary, count: pages.length })
  if (!pages.length)
    throw new AuditError(
      'Không tìm thấy URL cùng nguồn trong sitemap. Kiểm tra giao thức, www và đường dẫn XML.',
    )
  let next = 0,
    completed = 0,
    bytes = 0,
    stopped = false,
    errors = 0
  const gap = options.gap ?? 450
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
      if (bytes >= limits.pageBytes) {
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
      if (stopped && bytes < limits.pageBytes) return
      if (row.error) errors++
      const inspection = await inspect(item.url)
      signal.throwIfAborted()
      emit({ type: 'page', row: { ...item, ...row, inspection }, completed: ++completed })
    }
  }
  await Promise.all([run(), run()])
  emit({ type: 'done', completed, errors, limited: completed < pages.length })
}
