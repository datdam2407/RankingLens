import Papa from 'papaparse'
import { columns as aliases, label, queryKey, usMarkets } from './queries.js'

export const tools = {
  planner: 'Google Keyword Planner',
  trends: 'Google Trends',
  gsc: 'Google Search Console',
  vn: 'KeywordPlanner.vn',
  semrush: 'Semrush',
  ahrefs: 'Ahrefs',
  moz: 'Moz',
  kwfinder: 'KWFinder',
  keywordtool: 'KeywordTool.io',
}
export const exampleSource = 'Ví dụ giả lập'
export const localSource = 'Gợi ý cục bộ'
export const providerSource = 'DataForSEO Labs'
export const maxRows = 20000
const fields = ['volume', 'cpc', 'kd', 'intent', 'trend', 'related', 'clicks', 'impressions', 'ctr', 'position']

// Exact matches only. New observations override individual fields, never sum estimates.
// Keep per-field attribution even when the result is later merged with another import.
export function mergeResearch(...batches) {
  const result = new Map()
  for (const batch of batches) {
    for (const item of batch) {
      const keyword = queryKey(item.keyword)
      if (!keyword || keyword.length > 300) continue
      const row = result.get(keyword) || { keyword, sources: [], by: {} }
      const sources = item.sources || [item.source]
      for (const name of sources) if (!row.sources.includes(name)) row.sources.push(name)
      for (const field of fields) {
        if (item[field] == null || item[field] === '') continue
        const source = item.by?.[field] || item.source
        if (source === localSource && row[field] != null) continue
        row[field] = item[field]
        row.by[field] = source
      }
      result.set(keyword, row)
      if (result.size > maxRows) throw new Error('Bảng vượt quá 20.000 từ khóa. Hãy chia nhỏ dữ liệu.')
    }
  }
  return [...result.values()]
}

const intents = {
  i: 'Thông tin',
  informational: 'Thông tin',
  information: 'Thông tin',
  c: 'Thương mại',
  commercial: 'Thương mại',
  commercial_investigation: 'Thương mại',
  t: 'Giao dịch',
  transactional: 'Giao dịch',
  n: 'Điều hướng',
  navigational: 'Điều hướng',
}
export function searchIntent(raw) {
  const labels = queryKey(raw)
    .split(/[,;|/]+/)
    .map((part) => {
      const key = part.trim()
      return Object.hasOwn(intents, key)
        ? intents[key]
        : Object.values(intents).find((s) => queryKey(s) === key)
    })
    .filter(Boolean)
  return [...new Set(labels)].join(' / ') || null
}

export function splitKeywords(input) {
  return [
    ...new Set(
      input
        .split(/[,;\r\n]+/)
        .map(queryKey)
        .filter(Boolean),
    ),
  ]
}

// Both sides of the paid dialog use the same whitelist. No URLs, domains, emails,
// numbers resembling contact details, file contents or additional payload fields.
export function publicKeywords(input) {
  if (!Array.isArray(input) || !input.length || input.length > 100)
    throw new Error('Nhập từ 1 đến 100 từ khóa công khai.')
  const keywords = input.map((value) => {
    if (typeof value !== 'string' || value.length > 80 || /[\p{C}]/u.test(value))
      throw new Error('Mỗi từ khóa cần nằm trên một dòng và dài tối đa 80 ký tự.')
    const keyword = queryKey(value)
    if (
      !/^[a-z0-9][a-z0-9 '&+()-]*\??$/.test(keyword) ||
      !/[a-z]/.test(keyword) ||
      keyword.replace(/\D/g, '').length >= 7 ||
      keyword.split(' ').length > 10
    )
      throw new Error(
        'Chỉ dùng cụm từ tiếng Anh công khai, tối đa 10 từ. Không nhập URL, tên miền, email, số điện thoại hoặc thông tin riêng.',
      )
    return keyword
  })
  return [...new Set(keywords)]
}

export const isQuestion = (text) =>
  /^(?:how|what|where|when|which|why|who|can|could|is|are|do|does|should|will|would)\b|\?$/i.test(text)
export function expandKeywords(seeds) {
  if (!seeds.length || seeds.length > 20 || seeds.some((s) => s.length > 100))
    throw new Error('Nhập 1–20 từ khóa gốc, mỗi cụm tối đa 100 ký tự.')
  const rows = []
  const add = (keyword, hint) => rows.push({ keyword, source: localSource, intent: searchIntent(hint) })
  for (const seed of seeds) {
    const question = isQuestion(seed)
    add(seed, question ? 'i' : null)
    if (question) {
      add(seed.replace(/\?$/, '') + ' for beginners?', 'i')
      add(seed.replace(/\?$/, '') + ' in the US?', 'i')
      continue
    }
    add(`${seed} for beginners`, 'i')
    add(`${seed} step by step guide`, 'i')
    add(`best ${seed} alternatives`, 'c')
    add(`${seed} reviews and comparisons`, 'c')
    add(`${seed} near me`, 't')
    add(`${seed} deals in the US`, 't')
    add(`what is ${seed}?`, 'i')
    add(`how does ${seed} work?`, 'i')
    add(`how much does ${seed} cost?`, 'c')
    add(`where to buy ${seed}?`, 't')
  }
  return mergeResearch(rows)
}

// Only inspect the active report when explicitly requested; never return URL/page data.
export function reportKeywords(report, seeds) {
  if (!report || report.source === 'example' || report.demo) return []
  const groups = (report.groups || []).flatMap((g) => [
    { keyword: g.primary, volume: g.volumeUS },
    ...[...(g.secondary || []), ...(g.questions || [])].map((keyword) => ({ keyword })),
  ])
  const queries = (report.queries || []).map(({ query, volume, clicks, impressions, ctr, position }) => ({
    keyword: query,
    volume,
    clicks,
    impressions,
    ctr,
    position,
  }))
  const words = (s) => queryKey(s).match(/[\p{L}\d]+/gu) || []
  const tokens = seeds.map(words).filter((terms) => terms.length)
  return mergeResearch(
    [...groups, ...queries]
      .filter(({ keyword }) => {
        if (!seeds.length) return true
        const available = new Set(words(keyword))
        return tokens.some((terms) => terms.every((term) => available.has(term)))
      })
      .map((row) => ({ ...row, source: 'Báo cáo SEO' })),
  )
}

const keywordHeader = (s) =>
  aliases.query.includes(s) ||
  /^(?:keyword phrase|keyword ideas?|search terms|related queries|y tuong tu khoa|cum tu tim kiem)$/.test(s)
const headers = {
  keyword: keywordHeader,
  volume: (s) =>
    aliases.volume.includes(s) ||
    /^(?:vol|searches|monthly searches|average monthly searches|avg search volume|search volume per month|search volume 12m|volume 12 months|luot tim kiem hang thang|luot tim kiem trung binh hang thang|so lan tim kiem trung binh hang thang|luong tim kiem|luot tim kiem)$/.test(
      s,
    ),
  cpc: (s) => /^(?:(?:avg|average) )?(?:cpc|cost per click|cpc trung binh)(?: usd| us)?$/.test(s),
  kd: (s) =>
    /^(?:kd|keyword difficulty|seo difficulty|difficulty|keyword difficulty score|kd score|do kho tu khoa)(?: 100)?$/.test(
      s,
    ),
  intent: (s) => /^(?:intent|search intent|intents|main intent|y dinh tim kiem|muc dich tim kiem)$/.test(s),
  trend: (s) => /^(?:trend|trends|search trend|xu huong)$/.test(s),
  currency: (s) => /^(?:currency|currency code|don vi tien te|tien te)$/.test(s),
  country: (s) => aliases.country.includes(s),
  clicks: (s) => aliases.clicks.includes(s),
  impressions: (s) => aliases.impressions.includes(s) || s === 'tong so luot hien thi',
  ctr: (s) => aliases.ctr.includes(s),
  position: (s) => aliases.position.includes(s),
}
const dateHeader = /^(?:date|day|week|month|time|ngay|tuan|thang|thoi gian)$/
const section = /^(?:top|rising|hang dau|dang tang|tang dot bien)$/

function number(value, field = '') {
  let text = queryKey(value).replace(/\s/g, '')
  const count = ['volume', 'clicks', 'impressions'].includes(field)
  if (field === 'cpc') text = text.replace(/^(?:us\$|\$|usd)|usd$/g, '')
  const percent = text.endsWith('%') && (field === 'kd' || field === 'ctr')
  if (percent) text = text.slice(0, -1)
  const scale = count && /[km]$/.test(text) ? (text.endsWith('k') ? 1000 : 1e6) : 1
  if (scale > 1) text = text.slice(0, -1)
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replaceAll(',', '')
  else if (count && /^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replaceAll('.', '')
  else text = text.replace(',', '.')
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(text)) return null
  let n = Number(text) * scale
  if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER || (count && !Number.isInteger(n))) return null
  if (field === 'ctr' && (percent || n > 1)) n /= 100
  if ((field === 'kd' && n > 100) || (field === 'ctr' && n > 1) || (field === 'position' && !n)) return null
  return n
}

// Excel exports can contain a report name, date range, and embedded commas before
// the actual table. Detect the delimiter on a header, not on the first line.
function findTable(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  for (let index = 0; index < Math.min(35, lines.length); index++) {
    const line = lines[index].trim()
    if (!line || line.length > 30000) continue
    if (section.test(label(line))) {
      const first = lines[index + 1] || ''
      const delimiter = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ','
      return { lines, index, delimiter, type: 'related' }
    }
    for (const delimiter of ['\t', ';', ',']) {
      if (!line.includes(delimiter)) continue
      const names = Papa.parse(line, { delimiter }).data[0].map(label)
      if (names.some(keywordHeader)) return { lines, index, delimiter, type: 'table' }
      // A GSC chart by date has no keyword column; do not turn its headings into terms.
      if (dateHeader.test(names[0]) && names.length > 1 && !names.some(headers.impressions))
        return { lines, index, delimiter, type: 'series' }
    }
  }
  throw new Error(
    'Không tìm thấy tiêu đề bảng. Cần cột Keyword, Query, Từ khóa hoặc chuỗi thời gian Google Trends.',
  )
}

function inferSource(names) {
  if (names.includes('metric sources')) return 'CSV RankLens'
  if (
    names.some((s) => /avg monthly searches|top of page bid|competition indexed|trung binh hang thang/.test(s))
  )
    return tools.planner
  if (names.some(headers.impressions) && names.some(headers.clicks)) return tools.gsc
  if (names.some((s) => /competitive density|serp features by keyword|number of results/.test(s)))
    return tools.semrush
  if (names.some((s) => /traffic potential|parent topic|global volume|global search volume/.test(s)))
    return tools.ahrefs
  return 'CSV/TSV'
}

function series(raw, unit, period = '', max = Infinity) {
  const values = raw.slice(-120).map((value) => {
    const n = number(value)
    return n > max ? null : n
  })
  return values.filter((v) => v != null).length < 2 ? null : { values, unit, period }
}
function trendsRows(type, head, data) {
  const rows = []
  if (type === 'series') {
    if (head.length > 101) throw new Error('Chỉ nhập tối đa 100 chuỗi Google Trends một lần.')
    const points = data.filter((r) => r.length > 1 && /\d/.test(r[0])).slice(-120)
    const period = points.length ? `${points[0][0]} → ${points.at(-1)[0]}` : ''
    for (let i = 1; i < head.length; i++) {
      const place = head[i].match(/:\s*\((.+)\)\s*$/)
      if (place && !usMarkets.has(label(place[1]))) continue
      const keyword = place ? head[i].slice(0, place.index) : head[i]
      const trend = series(
        points.map((r) => r[i]),
        'Google Trends · 0–100',
        period,
        100,
      )
      if (trend) rows.push({ keyword, source: tools.trends, trend })
    }
    return rows
  }
  let rising = false
  for (const [key, ...rest] of [head, ...data]) {
    if (section.test(label(key))) rising = !/^(top|hang dau)$/.test(label(key))
    else if (rest.length) {
      const score = rest.join(',').trim()
      const breakout = /^(?:breakout|dot pha|tang dot bien)$/.test(label(score))
      if (score.length <= 30 && (breakout || /^\+?[0-9.,]+%?$/.test(score)))
        rows.push({ keyword: key, source: tools.trends, related: `${rising ? 'Tăng' : 'Top'} · ${score}` })
    }
  }
  return rows
}

export function parseResearch(text, selected = '') {
  if (!text || text.length > 5 * 1024 * 1024) throw new Error('Nhập bảng có dữ liệu, tối đa 5 MB.')
  const { lines, index, delimiter, type } = findTable(text)
  const parsed = Papa.parse(lines.slice(index).join('\n'), {
    delimiter,
    skipEmptyLines: 'greedy',
    preview: maxRows + 2,
  })
  if (parsed.errors.length) throw new Error('CSV có dấu ngoặc kép không hợp lệ. Hãy kiểm tra tệp hoặc thử TSV.')
  const [head, ...data] = parsed.data
  if (data.length > maxRows) throw new Error('Mỗi bảng chỉ được chứa tối đa 20.000 dòng dữ liệu.')
  const columns = head.map(label)
  const source = Object.hasOwn(tools, selected) ? tools[selected] : inferSource(columns)
  const col = Object.fromEntries(
    Object.entries(headers).map(([key, matches]) => [key, columns.findIndex(matches)]),
  )
  const months = columns.flatMap((name, i) => (/^(?:searches|luot tim kiem) .+ \d{4}$/.test(name) ? [i] : []))
  const originIndex = columns.indexOf('sources')
  let skipped = 0
  const rows = []
  if (type !== 'table') {
    rows.push(...trendsRows(type, head, data))
    if (type === 'series') skipped = head.length - 1 - rows.length
  } else
    for (const values of data) {
      if (values[originIndex]?.includes(exampleSource))
        throw new Error('Không nhập lại số liệu giả lập vào bảng thật. Hãy dùng Xem ví dụ khi bảng trống.')
      const keyword = queryKey(values[col.keyword])
      const market = label(values[col.country])
      const repeatedHeader =
        values[col.keyword] === head[col.keyword] && head.every((cell, i) => cell === values[i])
      if (
        !keyword ||
        keyword.length > 300 ||
        (market && !usMarkets.has(market) && market !== '2840') ||
        values.length > head.length ||
        repeatedHeader
      ) {
        skipped++
        continue
      }
      const row = { keyword, source }
      const price = label(values[col.currency])
      for (const field of ['volume', 'cpc', 'kd', 'clicks', 'impressions', 'ctr', 'position']) {
        if (field === 'cpc' && ((price && price !== 'usd') || /[€£¥₫₹]/.test(head[col.cpc]))) continue
        row[field] = number(values[col[field]], field)
      }
      row.intent = searchIntent(values[col.intent])
      const trend = values[col.trend]
      if (months.length > 1) {
        row.trend = series(
          months.map((i) => values[i]),
          'Lượt tìm',
          `${head[months[0]]} → ${head[months.at(-1)]}`,
        )
      } else if (trend) {
        row.trend = series(
          trend
            .replace(/[[\]]/g, '')
            .split(/[,;|\s]+/)
            .slice(-120),
          'Chỉ số theo tệp',
        )
      }
      rows.push(row)
    }
  const merged = mergeResearch(rows)
  if (!merged.length) throw new Error('Không tìm thấy từ khóa hợp lệ. Kiểm tra dữ liệu và cột quốc gia (US).')
  return { rows: merged, skipped }
}

export function researchCsv(rows) {
  const data = rows.map((row) => [
    row.keyword,
    row.volume,
    row.cpc,
    row.kd,
    row.intent,
    row.trend?.values.join(';'),
    row.trend?.unit,
    row.trend?.period,
    row.related,
    row.clicks,
    row.impressions,
    row.ctr == null ? null : `${row.ctr * 100}%`,
    row.position,
    row.sources.join(' | '),
    Object.entries(row.by)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | '),
  ])
  return (
    '\uFEFF' +
    Papa.unparse(
      {
        fields: [
          'Keyword',
          'Volume',
          'CPC (USD)',
          'KD',
          'Intent',
          'Trend',
          'Trend unit',
          'Period',
          'Related queries',
          'Clicks',
          'Impressions',
          'CTR',
          'Position',
          'Sources',
          'Metric sources',
        ],
        data,
      },
      { escapeFormulae: /^[\s\p{C}]*[=+@\-＝＋＠－]/u },
    )
  )
}
