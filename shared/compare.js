import { scoreChecks } from '../server/analysis/score.js'

export const maxSites = 6
export function targetUrl(input) {
  const text = String(input ?? '').trim()
  if (!text || /\s|\\/.test(text) || /^(?!https?:\/\/)[a-z\d+.-]+:/i.test(text) || text.length > 2048)
    throw new Error('Nhập URL HTTP hoặc HTTPS hợp lệ.')
  let url
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    throw new Error('URL không hợp lệ.')
  }
  if (!url.hostname.includes('.') || url.username || url.password || url.port)
    throw new Error('Không nhập URL riêng tư, thông tin đăng nhập hoặc cổng tùy chỉnh.')
  url.hash = ''
  return url.href
}
export function siteLabel(input) {
  const url = new URL(input)
  return url.hostname.replace(/^www\./, '') + (url.pathname === '/' ? '' : url.pathname) + url.search
}
function identity(input) {
  const u = new URL(input)
  for (const key of [...u.searchParams.keys()])
    if (/^(?:utm_|gclid$|fbclid$)/i.test(key)) u.searchParams.delete(key)
  u.searchParams.sort()
  return u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search
}
export function parseList(value) {
  return value
    .trim()
    .split(/(?:\s+vs\.?\s+|\s+|[,;](?=https?:\/\/))/i)
    .filter(Boolean)
}
export function targets(rows) {
  const entered = rows.filter((row) => row.url.trim())
  if (entered.length < 2 || entered.length > maxSites)
    throw new Error(`Hãy nhập từ 2 đến ${maxSites} URL khác nhau.`)
  const seen = new Set()
  return entered.map((row, i) => {
    let url
    try {
      url = targetUrl(row.url)
    } catch (error) {
      throw new Error(`Trang ${i + 1}: ${error.message}`)
    }
    const key = identity(url)
    if (seen.has(key))
      throw new Error(
        `Trang ${i + 1} trùng với một URL đã nhập. Kiểm tra www, giao thức hoặc tham số theo dõi.`,
      )
    seen.add(key)
    return { ...row, url }
  })
}

// At most two audits in flight. Failure of one origin never replaces a successful report.
export async function scanSites(rows, request, signal, progress = () => {}) {
  const results = new Array(rows.length)
  let next = 0,
    done = 0
  async function run() {
    while (next < rows.length) {
      signal.throwIfAborted()
      const index = next++,
        row = rows[index]
      let report
      try {
        report = row.report ?? (await request(row.url, signal))
      } catch {
        report = { error: 'Không thể kết nối máy chủ kiểm tra.' }
      }
      signal.throwIfAborted()
      if (report?.error || !report?.checks)
        results[index] = { ...row, error: report?.error || 'Thiếu báo cáo.' }
      else {
        const error =
          report.transport?.status && report.transport.status !== 200
            ? `HTTP ${report.transport.status} · Không chấm nội dung trang lỗi.`
            : null
        results[index] = {
          ...row,
          report,
          error,
          queries: row.queries ?? report.queries ?? [],
          sourceLabel:
            row.sourceLabel ||
            (report.queries?.length ? (report.imported ? 'CSV · URL' : 'GSC · URL · 90 ngày') : ''),
        }
      }
      progress(++done)
    }
  }
  await Promise.all([run(), run()])
  const finalUrls = new Set()
  for (const row of results) {
    if (!row.report || row.error) continue
    const key = identity(row.report.url)
    if (finalUrls.has(key)) row.error = 'Chuyển hướng đến cùng trang với một bên khác.'
    finalUrls.add(key)
  }
  return results
}

const gates = new Set(['web-risk', 'http-status', 'html-size', 'robots-google', 'indexability', 'canonical'])
function capped(checks, full) {
  const failed = new Set(full.filter((c) => c.status === 'fail' && gates.has(c.id)).map((c) => c.id))
  return scoreChecks(checks, {
    unsafe: failed.has('web-risk'),
    noindex: failed.has('indexability'),
    robotsBlocked: failed.has('robots-google'),
    canonicalMismatch: failed.has('canonical'),
    servingCritical: failed.has('http-status') || failed.has('html-size'),
  })
}

// Compare exactly the intersection of measured checks, not unrelated page scores.
// An actual hard stop remains binding even if peers lack that measurement.
export function benchmark(sites) {
  const valid = sites.filter((s) => s.report && !s.error)
  if (valid.length < 2) return null
  const records = valid.map(
    (s) => new Map(s.report.checks.filter((c) => c.status !== 'unknown').map((c) => [c.id, c])),
  )
  const ids = [...records[0].keys()].filter((key) => records.every((map) => map.has(key)))
  if (!ids.length) return null
  const results = valid.map((site, i) => {
    const common = ids.map((key) => records[i].get(key))
    const strengths = [],
      actions = []
    for (const check of common) {
      const peers = records.map((map) => map.get(check.id))
      if (check.status === 'pass' && peers.some((c) => c.status !== 'pass')) strengths.push(check)
      if (check.status !== 'pass' && peers.some((c) => c.status === 'pass')) {
        actions.push({
          ...check,
          better: valid.filter((_, n) => peers[n].status === 'pass').map((s) => siteLabel(s.url)),
        })
      }
    }
    const priority = (c) => (gates.has(c.id) && c.status === 'fail' ? 0 : c.status === 'fail' ? 1 : 2)
    actions.sort((a, b) => priority(a) - priority(b))
    return {
      site,
      common,
      measured: records[i].size,
      ...capped(common, site.report.checks),
      strengths,
      actions,
    }
  })
  return {
    results,
    count: ids.length,
    coverage: results[0].pillars.map((_, p) => results[0].common.filter((c) => c.pillar === p).length),
  }
}
