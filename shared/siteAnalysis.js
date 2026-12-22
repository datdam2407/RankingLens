import Papa from 'papaparse'
import { metrics, queryKey } from './queries.js'

export const statusLabel = { indexed: 'Đã index', excluded: 'Chưa index', unknown: 'Chưa xác minh' }
export const blockerLabels = {
  indexability: 'noindex',
  canonical: 'Sai canonical',
  'robots-google': 'Chặn Googlebot',
  redirect: 'Chuyển hướng',
}
const groupFields = { title: 'Title', h1: 'H1', description: 'Meta description', primary: 'Chủ đề chính' }
function urlKey(value) {
  try {
    const url = new URL(value)
    url.hash = ''
    for (const name of [...url.searchParams.keys()])
      if (/^(utm_|fbclid$|gclid$)/i.test(name)) url.searchParams.delete(name)
    url.searchParams.sort()
    return url.href
  } catch {
    return ''
  }
}
function add(map, key, value) {
  if (!key) return
  if (!map.has(key)) map.set(key, [])
  map.get(key).push(value)
}
function top(a, b) {
  return (
    (b.clicks ?? 0) - (a.clicks ?? 0) ||
    (b.impressions ?? 0) - (a.impressions ?? 0) ||
    (a.position ?? Infinity) - (b.position ?? Infinity) ||
    a.query.localeCompare(b.query)
  )
}

// Cross-page evidence stays in the browser. Do not turn missing Search Console
// data into zero traffic or use an impression as proof of current indexation.
export function groupTraffic(rows) {
  const byPage = new Map()
  for (const r of rows) if (r.page) add(byPage, urlKey(r.page), r)
  const pageMetrics = new Map()
  for (const [page, observations] of byPage) {
    const grouped = new Map()
    for (const r of observations) add(grouped, queryKey(r.query), r)
    const queries = Array.from(grouped, ([query, list]) => ({ ...metrics(list), query })).sort(top)
    pageMetrics.set(page, { ...metrics(observations), queries })
  }
  return pageMetrics
}
export function crossPages(pages, traffic = new Map()) {
  const groups = new Map(),
    terms = new Map(),
    duplicates = []
  const rows = pages.map((item, i) => {
    const row = { ...item, key: i, duplicates: [], search: traffic.get(urlKey(item.url)) }
    if (!row.error) {
      for (const [field, label] of Object.entries(groupFields)) {
        const term = queryKey(row[field])
        if (!term) continue
        add(groups, label + '\n' + term, row)
      }
      for (const term of new Set(row.topics ?? [])) add(terms, queryKey(term), { row, kind: 'html' })
    }
    for (const query of row.search?.queries ?? []) {
      if (query.impressions > 0 || query.clicks > 0) add(terms, query.query, { row, kind: 'gsc', query })
    }
    return row
  })
  for (const [key, members] of groups) {
    if (members.length < 2) continue
    const [label, text] = key.split('\n')
    const group = { label, text, members: members.map((r) => r.key) }
    duplicates.push(group)
    for (const item of members) item.duplicates.push(group)
  }
  const keywords = []
  for (const [term, signals] of terms) {
    const measured = signals
      .filter((s) => s.kind === 'gsc')
      .map((s) => ({ ...s.query, url: s.row.url }))
      .sort(top)
    const html = signals.filter((s) => s.kind === 'html').map((s) => s.row.url)
    const owners = [...new Set(measured.map((v) => v.url))]
    const best = measured[0]
    const potential = measured.some((m) => m.position >= 5 && m.position <= 20 && m.impressions >= 50)
    const strong = measured.some((m) => m.position > 0 && m.position <= 10 && m.clicks > 0)
    const assessment =
      owners.length > 1
        ? 'Nhiều URL GSC'
        : strong
          ? 'Top 10 có nhấp'
          : potential
            ? 'Cơ hội 5–20'
            : measured.length
              ? 'Có GSC'
              : html.length > 1
                ? 'Trùng chủ đề'
                : 'Chỉ trên trang'
    keywords.push({
      term,
      measured,
      html,
      owners,
      best,
      potential,
      strong,
      assessment,
      urls: [...new Set([...owners, ...html])],
    })
  }
  keywords.sort(
    (a, b) =>
      b.owners.length - a.owners.length || b.urls.length - a.urls.length || a.term.localeCompare(b.term),
  )
  duplicates.sort((a, b) => b.members.length - a.members.length)
  return { rows, keywords, duplicates }
}
export function nextAction(row) {
  if (row.error) return row.error
  if (row.blockers?.length) return row.blockers.map((b) => blockerLabels[b]).join(' · ')
  if (row.inspection?.status === 'excluded')
    return row.inspection.coverage || 'Kiểm tra URL trong Search Console.'
  if (row.duplicates.length) return `Trùng ${row.duplicates.map((d) => d.label).join(', ')}`
  if (row.issues?.length) return row.issues[0].title
  return row.score == null ? 'Chưa có HTML để chấm' : 'Chưa thấy vấn đề ưu tiên'
}
function output(fields, data) {
  return (
    '\uFEFF' +
    Papa.unparse(
      { fields, data },
      { escapeFormulae: /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]|^[\t\r]/u, newline: '\r\n' },
    )
  )
}
export function siteCSV(rows, source) {
  return output(
    [
      'Nguồn',
      'URL',
      'Sitemap',
      'Lastmod',
      'URL đích',
      'HTTP',
      'Điểm HTML',
      'Số tiêu chí',
      'Google index',
      'Kết luận GSC',
      'Canonical Google',
      'Lần đọc gần nhất',
      'Tín hiệu kỹ thuật',
      'Title',
      'H1',
      'Mô tả',
      'Canonical',
      'Số từ',
      'Chủ đề chính',
      'Từ khóa GSC nổi bật',
      'Clicks',
      'Impressions',
      'CTR',
      'Vị trí TB',
      'Trùng',
      'Ưu tiên',
    ],
    rows.map((r) => [
      source,
      r.url,
      r.map,
      r.lastmod,
      r.finalUrl,
      r.http,
      r.score,
      r.measured,
      statusLabel[r.inspection?.status ?? 'unknown'],
      r.inspection?.coverage || r.inspection?.error,
      r.inspection?.googleCanonical,
      r.inspection?.lastCrawl,
      r.blockers?.map((b) => blockerLabels[b]).join(' | '),
      r.title,
      r.h1,
      r.description,
      r.canonical,
      r.words,
      r.primary,
      r.search?.queries?.[0]?.query,
      r.search?.clicks,
      r.search?.impressions,
      r.search?.ctr,
      r.search?.position,
      r.duplicates.map((d) => d.label).join(' | '),
      nextAction(r),
    ]),
  )
}
export function topicCSV(groups, source) {
  return output(
    [
      'Nguồn',
      'Từ khóa',
      'URL',
      'Chủ đề trên trang',
      'GSC US',
      'Clicks',
      'Impressions',
      'CTR',
      'Vị trí TB',
      'Nhận xét',
    ],
    groups.flatMap((g) => {
      const evidence = new Map(g.measured.map((m) => [m.url, m]))
      return g.urls.map((url) => {
        const q = evidence.get(url)
        return [
          source,
          g.term,
          url,
          g.html.includes(url) ? 'Có' : '',
          q ? 'Có' : '',
          q?.clicks,
          q?.impressions,
          q?.ctr,
          q?.position,
          g.assessment,
        ]
      })
    }),
  )
}
export function duplicateCSV(groups, rows, source) {
  return output(
    ['Nguồn', 'Trường', 'Nội dung trùng', 'URL', 'Số URL'],
    groups.flatMap((g) => g.members.map((i) => [source, g.label, g.text, rows[i].url, g.members.length])),
  )
}
