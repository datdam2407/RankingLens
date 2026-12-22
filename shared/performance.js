import Papa from 'papaparse'
import { columns, label, metrics, number, pageRef, queryKey, usMarkets } from './queries.js'

export const rowLimit = 50000
export const byteLimit = 16 * 1024 * 1024
const aliases = {
  query: [
    ...columns.query,
    'cac cum tu tim kiem hang dau',
    'cum tu tim kiem hang dau',
    'cac truy van hang dau',
  ],
  page: [...columns.page, 'trang hang dau', 'cac trang hang dau'],
  clicks: [...columns.clicks, 'so luot nhap'],
  impressions: [...columns.impressions, 'tong so lan hien thi'],
  ctr: columns.ctr,
  position: columns.position,
  country: columns.country,
}

export function cleanPage(raw) {
  if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw.trim())) return ''
  try {
    const url = new URL(raw)
    if (url.username || url.password) return ''
    url.hash = ''
    return url.href
  } catch {
    return ''
  }
}

export function performanceRow(query, page, values) {
  const { clicks, impressions, position } = values
  const ctr = impressions && clicks != null ? clicks / impressions : values.ctr
  return { query: queryKey(query), page: cleanPage(page), clicks, impressions, ctr, position }
}

const formula = /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]|^[\t\r\n]/u

// Retain the original grain (including date/device splits), not a roll-up that
// would make a second import count both the detail and the total.
export function performanceCSV(rows, sample = false) {
  const fields = ['query', 'page'].filter((field) => rows[0]?.[field])
  fields.push('clicks', 'impressions', 'ctr', 'position')
  const data = rows.map((row) => [...fields.map((field) => row[field]), sample ? 'sample' : 'gsc'])
  return '\uFEFF' + Papa.unparse({ fields: [...fields, 'RankLens US'], data }, { escapeFormulae: formula })
}

function checkInput(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Hãy nhập dữ liệu có tiêu đề cột.')
  if (
    text.length > byteLimit ||
    (text.length > byteLimit / 3 && new TextEncoder().encode(text).length > byteLimit)
  )
    throw new Error('Bảng vượt quá giới hạn 16 MB.')
}

function readTable(text) {
  const { data, errors } = Papa.parse(text.trimStart().replace(/^sep=[,;\t]\r?\n/i, ''), {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', ';', '\t'],
    preview: rowLimit + 12,
  })
  if (errors.some((e) => e.type === 'Quotes')) throw new Error('Dấu ngoặc kép trong CSV không khớp.')
  return data
}

export function parsePerformance(text) {
  checkInput(text)
  const data = readTable(text)
  const header = data
    .slice(0, 10)
    .findIndex((row) =>
      row.some((cell) => aliases.query.includes(label(cell)) || aliases.page.includes(label(cell))),
    )
  if (header < 0) throw new Error('Cần cột Query (Top queries) hoặc Page (Top pages).')
  if (data.length - header - 1 > rowLimit) throw new Error('Mỗi kỳ nhận tối đa 50.000 dòng.')
  const headers = data[header].map(label)
  if (isRankTable(headers))
    throw new Error('Đây là bảng xếp hạng. Hãy nhập ở mục “Top 30 · bản lưu” thay vì Search Console.')
  const index = {}
  for (const [name, names] of Object.entries(aliases)) {
    const matches = headers.flatMap((value, i) => (names.includes(value) ? [i] : []))
    if (matches.length > 1) throw new Error(`Cột ${name} bị lặp. Chỉ nhập một kỳ mỗi bảng.`)
    index[name] = matches[0] ?? -1
  }
  const source = headers.indexOf('ranklens us')
  const rows = []
  let excluded = 0,
    sample = false
  for (let i = header + 1; i < data.length; i++) {
    const cells = data[i]
    if (cells.length !== headers.length)
      throw new Error(`Dòng ${i + 1} không khớp số cột. Kiểm tra dấu phân cách.`)
    if (index.country >= 0) {
      const country = queryKey(cells[index.country])
      if (country !== 'mỹ' && !usMarkets.has(label(country))) {
        excluded++
        continue
      }
    }
    const values = {}
    for (const field of ['clicks', 'impressions', 'ctr', 'position']) {
      const value = cells[index[field]]?.trim()
      values[field] = number(value, field)
      if (value && values[field] == null && !/^(?:[-–—]|n\/?a|null)$/i.test(value))
        throw new Error(`Dòng ${i + 1}: ${field} không hợp lệ.`)
    }
    if (Object.values(values).every((v) => v == null))
      throw new Error(`Dòng ${i + 1}: cần Clicks, Impressions, CTR hoặc Position.`)
    if (values.impressions != null && values.clicks > values.impressions)
      throw new Error(`Dòng ${i + 1}: lượt nhấp vượt quá lượt hiển thị.`)
    let query = cells[index.query]
    if (cells[source] === 'sample') sample = true
    if (source >= 0 && query?.startsWith("'") && formula.test(query.slice(1))) query = query.slice(1)
    const row = performanceRow(query, cells[index.page], values)
    if ((index.page >= 0 && !row.page) || (index.query >= 0 && !row.query))
      throw new Error(`Dòng ${i + 1}: thiếu truy vấn hoặc URL tuyệt đối http(s) hợp lệ.`)
    rows.push(row)
  }
  if (!rows.length) throw new Error('Không tìm thấy dòng dữ liệu Mỹ (US) trong bảng này.')
  return { rows, excluded, sample, filtered: index.country >= 0 || source >= 0 }
}

function totals(rows) {
  if (!rows.length) return null
  const { clicks, impressions, ctr, position } = metrics(rows)
  return { clicks, impressions, ctr, position }
}

// Do not treat an absent query/page as zero. Search Console withholds some
// rows for privacy and caps top rows, and a CSV may itself be a subset.
function compare(current, previous) {
  return {
    current,
    previous,
    clicksDelta:
      current?.clicks == null || previous?.clicks == null ? null : current.clicks - previous.clicks,
    movement:
      current?.position == null || previous?.position == null ? null : previous.position - current.position,
  }
}

function leaderFirst(a, b) {
  return (
    (b.current?.clicks ?? -1) - (a.current?.clicks ?? -1) ||
    (b.current?.impressions ?? -1) - (a.current?.impressions ?? -1) ||
    (a.current?.position ?? Infinity) - (b.current?.position ?? Infinity) ||
    a.name.localeCompare(b.name)
  )
}

function collect(map, key, name, period, row, otherKey, otherName) {
  if (!map.has(key)) map.set(key, { key, name, current: [], previous: [], details: new Map() })
  const group = map.get(key)
  group[period].push(row)
  if (otherName) collect(group.details, otherKey, otherName, period, row)
}

function finish(map) {
  return Array.from(map.values(), ({ key, name, current, previous, details }) => {
    const members = finish(details)
    const active = members.filter(
      ({ current: row }) => row && (row.impressions || row.clicks || row.position),
    )
    return {
      key,
      name,
      ...compare(totals(current), totals(previous)),
      members,
      winner: active[0]?.name,
      activeCount: active.length,
    }
  }).sort(leaderFirst)
}

export function analyzePerformance(current, previous = []) {
  const mode = (row) => (row.page && row.query ? 'pairs' : row.page ? 'pages' : 'queries')
  const grain = mode(current[0])
  if (previous.length && mode(previous[0]) !== grain)
    throw new Error(
      'Hai kỳ cần cùng loại bảng: Query × Page, chỉ Query hoặc chỉ Page. Không thể ghép hai bảng rời.',
    )
  const pages = new Map(),
    queries = new Map()
  for (const [period, rows] of Object.entries({ current, previous })) {
    for (const row of rows) {
      const ref = pageRef(row.page)
      // Competing domains for a query are not cannibalizing each other.
      const keyword = `${ref?.host || ''}\n${row.query}`
      if (row.page) collect(pages, ref.key, row.page, period, row, keyword, row.query)
      if (row.query) collect(queries, keyword, row.query, period, row, ref?.key, row.page)
    }
  }
  const pageList = finish(pages),
    queryList = finish(queries)
  return {
    grain,
    compared: previous.length > 0,
    ...compare(totals(current), totals(previous)),
    pages: pageList,
    queries: queryList,
    collisions: queryList.filter((row) => row.activeCount > 1),
    declines: pageList.filter((row) => row.clicksDelta < 0).sort((a, b) => a.clicksDelta - b.clicksDelta),
    emerging: queryList
      .filter((row) => previous.length && row.current && (!row.previous || row.clicksDelta > 0))
      .sort((a, b) => (b.clicksDelta ?? b.current.clicks) - (a.clicksDelta ?? a.current.clicks)),
  }
}

export function inRank(row, range) {
  const now = row.current?.position,
    then = row.previous?.position
  if (range === 'missing') return !row.current && !!row.previous
  if (range === 'lost') return then != null && then <= 30 && now > 30
  if (range === 'up') return row.movement > 0
  if (range === 'down') return row.movement < 0
  return !range || (now != null && now <= Number(range))
}

export function samplePerformance() {
  function period(index) {
    return [
      ['beginner trail guide', 'trails', [85, 1200, 3.2], [140, 1550, 2.1]],
      ['beginner trail guide', 'hiking', [21, 800, 8.7], [9, 460, 14.9]],
      ['day hike checklist', 'hiking', [28, 710, 12], [64, 1050, 6.4]],
      ['day hike checklist', 'packing', [17, 420, 17.8], [4, 180, 23.3]],
      ['summer hikes', 'trails', [49, 630, 5.2], [11, 280, 19]],
      ['best hiking boots', 'gear', [12, 630, 35.2], [58, 1700, 12.7]],
      ['trail safety', 'safety', [119, 1520, 1.8], [76, 1380, 3.1]],
      ['hiking with kids', 'family', [38, 860, 9.5], null],
      ['rainy day hikes', 'weather', null, [19, 374, 18]],
    ]
      .filter((item) => item[index])
      .map((item) => {
        const [clicks, impressions, position] = item[index]
        return performanceRow(item[0], `https://example.org/${item[1]}`, { clicks, impressions, position })
      })
  }
  return { current: { rows: period(2), sample: true }, previous: { rows: period(3), sample: true } }
}

// These snapshots contain actual organic ranks, never GSC averages. They have
// their own schema to prevent accidental comparison across data sources.
export const serpType = 'ranklens/google-us-en-desktop/organic/v1'

function isRankTable(headers) {
  return headers.length === 3 && ['query', 'rank', 'url'].every((name) => headers.includes(name))
}

// Both formats produce the same portable v1 snapshot. No search or URL requests
// are needed; timestamps on saved JSON are authoritative when reimported.
export function parseSerp(text, capturedAt = new Date().toISOString()) {
  checkInput(text)
  if (text.trimStart().startsWith('{')) {
    let snapshot
    try {
      snapshot = JSON.parse(text.trim())
    } catch {
      throw new Error('Không đọc được JSON. Hãy chọn bản lưu Top 30 do RankLens xuất.')
    }
    return readSerp(snapshot)
  }
  const rows = readTable(text)
  const headers = rows[0]?.map(label) ?? []
  if (!isRankTable(headers)) throw new Error('Cần đúng ba cột Query,Rank,URL trong CSV hoặc TSV.')
  if (rows.length < 2) throw new Error('Bảng Top 30 chưa có dòng dữ liệu.')
  if (rows.length - 1 > rowLimit) throw new Error('Mỗi kỳ nhận tối đa 50.000 dòng.')
  if (!Number.isFinite(Date.parse(capturedAt))) throw new Error('Hãy chọn thời điểm ghi nhận thứ hạng.')
  const [q, r, u] = ['query', 'rank', 'url'].map((name) => headers.indexOf(name))
  const queries = new Map()
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i]
    if (cells.length !== 3) throw new Error(`Dòng ${i + 1}: cần đủ ba cột Query,Rank,URL.`)
    const query = queryKey(cells[q])
    const rank = cells[r].trim()
    const page = cells[u]
    if (!query) throw new Error(`Dòng ${i + 1}: thiếu từ khóa.`)
    if (!/^\d+$/.test(rank) || +rank < 1 || +rank > 30)
      throw new Error(`Dòng ${i + 1}: Rank phải là số nguyên từ 1 đến 30.`)
    if (!queries.has(query)) queries.set(query, { query, items: [] })
    queries.get(query).items.push({ rank: +rank, page })
  }
  const snapshot = readSerp({ type: serpType, capturedAt, results: [...queries.values()] })
  // A normalized URL and the JSON structure can be larger than the original CSV.
  checkInput(JSON.stringify(snapshot))
  return snapshot
}

export function readSerp(snapshot) {
  const invalid = new Error('Bản lưu không hợp lệ. Chọn tệp JSON Top 30 Google US do RankLens xuất.')
  if (
    snapshot?.type !== serpType ||
    typeof snapshot.capturedAt !== 'string' ||
    !Number.isFinite(Date.parse(snapshot.capturedAt)) ||
    !Array.isArray(snapshot.results) ||
    !snapshot.results.length
  )
    throw invalid
  const queries = new Set()
  let count = 0
  const results = snapshot.results.map((result) => {
    const query = typeof result?.query === 'string' && queryKey(result.query)
    if (!query || queries.has(query) || !Array.isArray(result.items) || !result.items.length) throw invalid
    queries.add(query)
    count += result.items.length
    if (count > rowLimit) throw new Error('Mỗi kỳ nhận tối đa 50.000 dòng.')
    const ranks = new Set()
    const items = result.items.map((item) => {
      const page = cleanPage(item?.page),
        rank = item?.rank
      if (!page) throw new Error('Cần URL tuyệt đối http(s) hợp lệ, không chứa thông tin đăng nhập.')
      if (!Number.isInteger(rank) || rank < 1 || rank > 30) throw invalid
      if (ranks.has(rank)) throw new Error(`Trùng hạng ${rank} cho từ khóa “${query}”.`)
      ranks.add(rank)
      return { rank, page }
    })
    return { query, items: items.sort((a, b) => a.rank - b.rank) }
  })
  return { type: serpType, capturedAt: new Date(snapshot.capturedAt).toISOString(), results }
}

export function serpMovements(result, previous) {
  const before = previous?.results.find((item) => item.query === result.query)
  const rows = new Map()
  for (const [period, items] of [
    ['current', result.items],
    ['previous', before?.items || []],
  ]) {
    for (const { rank, page } of items) {
      const { key } = pageRef(page)
      if (!rows.has(key)) rows.set(key, { key, name: page })
      const row = rows.get(key)
      if (!row[period]) row[period] = { position: rank }
    }
  }
  return {
    compared: !!before,
    rows: Array.from(rows.values(), (row) => ({ ...row, ...compare(row.current, row.previous) })),
  }
}
