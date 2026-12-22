import Papa from 'papaparse'
import { queryKey } from './queries.js'
import { phrase } from './signals.js'

export const metrics = {
  clicks: 'Lượt nhấp',
  position: 'Vị trí',
  impressions: 'Hiển thị',
  ctr: 'CTR',
  volume: 'Tìm/tháng',
}
export const hasPerformance = (r) => r && (r.clicks > 0 || (r.position > 0 && r.position <= 10))
const rank = (v, fallback) => (Number.isFinite(v) ? v : fallback)

// This is a per-site shortlist, never a score shared between unrelated data sources.
export function topQueries(rows = []) {
  return rows
    .filter(hasPerformance)
    .sort(
      (a, b) =>
        rank(b.clicks, 0) - rank(a.clicks, 0) ||
        rank(a.position, Infinity) - rank(b.position, Infinity) ||
        rank(b.impressions, 0) - rank(a.impressions, 0) ||
        a.query.localeCompare(b.query, 'en'),
    )
}
function pagePhrases(report) {
  if (!report?.meta) return []
  const { title, h1 = [], headings = [] } = report.meta
  const found = new Map()
  const candidates = new Set((report.groups || []).flatMap((g) => [g.primary, ...g.secondary]).map(queryKey))
  for (const [location, values] of [
    ['Title', [title]],
    ['H1', h1],
    ['H2–H6', headings.filter((h) => !/^H1\s*·/.test(h))],
  ]) {
    for (const text of values) {
      const norm = queryKey(text).replace(/^h[1-6]\s*·\s*/, '')
      const parts = norm
        .split(/\s*[|,:;•·–—]\s*/)
        .filter((v) => v && v.length <= 78 && v.split(' ').length <= 8 && phrase(v))
      const words = ` ${norm.replace(/[^\p{L}\p{N}]+/gu, ' ')} `
      for (const term of candidates) {
        if (term && words.includes(` ${term} `)) parts.push(term)
      }
      for (const term of parts) {
        if (!found.has(term)) found.set(term, new Set())
        found.get(term).add(location)
      }
    }
  }
  return [...found].map(([query, values]) => ({ query, where: [...values].join(' · ') }))
}
export function keywordMatrix(sites, onPage = false) {
  const matrix = new Map()
  for (const [i, site] of sites.entries()) {
    const rows = onPage ? (site.error ? [] : pagePhrases(site.report)) : (site.queries ?? [])
    for (const row of rows) {
      const key = queryKey(row.query)
      if (!key) continue
      if (!matrix.has(key)) matrix.set(key, { query: key, entries: Array(sites.length).fill(null) })
      matrix.get(key).entries[i] = row
    }
  }
  return [...matrix.values()]
}
export function filterMatrix(
  rows,
  { focus = 0, metric = 'clicks', filter = 'all', search = '', onPage = false } = {},
) {
  const needle = queryKey(search)
  const value = (row) => {
    if (onPage) return row.entries.filter(Boolean).length
    const numbers = row.entries.map((r) => r?.[metric]).filter(Number.isFinite)
    return metric === 'position' ? -Math.min(...numbers) : Math.max(...numbers)
  }
  return rows
    .filter(({ query, entries }) => {
      if (!query.includes(needle)) return false
      const seen = entries.filter(Boolean).length
      if (filter === 'overlap') return seen >= 2
      if (filter === 'unique') return !!entries[focus] && seen === 1
      if (filter === 'missing') return !entries[focus] && (onPage || entries.some(hasPerformance))
      if (filter === 'behind')
        return (
          entries[focus]?.position > 0 &&
          entries.some((r) => r?.position > 0 && r.position < entries[focus].position)
        )
      return true
    })
    .sort((a, b) => value(b) - value(a) || a.query.localeCompare(b.query, 'en'))
}

export function leaders(entries, metric) {
  const numbers = entries.map((r) => r?.[metric]).filter(Number.isFinite)
  if (numbers.length < 2 || Math.min(...numbers) === Math.max(...numbers) || metric === 'volume') return []
  const best = metric === 'position' ? Math.min(...numbers) : Math.max(...numbers)
  return entries.map((r, i) => (r?.[metric] === best ? i : -1)).filter((i) => i >= 0)
}
function csv(fields, data) {
  return (
    '\uFEFF' +
    Papa.unparse(
      { fields, data },
      { escapeFormulae: /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]|^[\t\r]/u, newline: '\r\n' },
    )
  )
}
export function keywordComparisonCSV(sites, rows, onPage) {
  const data = []
  for (const { query, entries } of rows) {
    entries.forEach((entry, i) => {
      const s = sites[i]
      const label = s.demo ? 'Giả lập' : onPage ? 'Nội dung hiển thị' : s.sourceLabel || 'Chưa có nguồn'
      data.push([
        query,
        s.url,
        label,
        entry ? 'Có trong nguồn' : 'Chưa ghi nhận',
        entry?.where ?? '',
        entry?.clicks ?? '',
        entry?.impressions ?? '',
        entry?.ctr == null ? '' : `${+(entry.ctr * 100).toFixed(2)}%`,
        entry?.position ?? '',
        entry?.volume ?? '',
      ])
    })
  }
  return csv(
    [
      'Từ khóa',
      'Website',
      'Nguồn',
      'Phạm vi',
      'Vị trí trong HTML',
      'Nhấp',
      'Hiển thị',
      'CTR',
      'Vị trí US',
      'Tìm/tháng',
    ],
    data,
  )
}
export function comparisonCSV({ results, count }, labels) {
  return csv(
    [
      'URL',
      'Nguồn',
      'Tiêu chí chung',
      'Điểm chung',
      'Điểm riêng',
      'Giới hạn',
      ...labels,
      'Điểm mạnh',
      'Việc cần làm',
    ],
    results.map((r) => [
      r.site.url,
      r.site.demo ? 'Giả lập' : r.site.report.source,
      count,
      r.score,
      r.site.report.score,
      r.gates.join(' | '),
      ...r.pillars.map((p) => p.score ?? ''),
      r.strengths.map((c) => c.title).join(' | '),
      r.actions.map((c) => `${c.title}: ${c.fix}`).join(' | '),
    ]),
  )
}
