import Papa from 'papaparse'

// Deliberately do not stem or fuzzy-match metrics. A closely related phrase
// should never inherit another query's impressions, CTR or position.
export function queryKey(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .trim()
    .replace(/\s+/g, ' ')
}

function label(value) {
  return queryKey(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const columns = {
  query: [
    'top queries',
    'query',
    'queries',
    'search query',
    'search queries',
    'keyword',
    'keywords',
    'top keywords',
    'grounding query',
    'grounding queries',
    'top grounding queries',
    'search term',
    'phrase',
    'truy van hang dau',
    'truy van',
    'tu khoa',
  ],
  clicks: ['clicks', 'click', 'total clicks', 'so lan nhap', 'luot nhap', 'tong so luot nhap'],
  impressions: ['impressions', 'impr', 'total impressions', 'so lan hien thi', 'luot hien thi'],
  ctr: ['ctr', 'avg ctr', 'average ctr', 'click through rate', 'ty le nhap'],
  position: [
    'position',
    'avg position',
    'current position',
    'organic position',
    'rank',
    'current rank',
    'average position',
    'avg search position',
    'average search position',
    'vi tri',
    'vi tri trung binh',
  ],
  volume: [
    'volume',
    'search volume',
    'us search volume',
    'us volume',
    'volume us',
    'search volume us',
    'monthly volume',
    'monthly search volume',
    'avg monthly searches',
  ],
  country: ['country', 'country code', 'country region', 'market', 'quoc gia'],
  page: [
    'page',
    'pages',
    'top pages',
    'url',
    'page url',
    'landing page',
    'landing page url',
    'target url',
    'cited url',
    'cited page',
    'trang',
    'trang dich',
  ],
}

const usMarkets = new Set([
  'us',
  'usa',
  'u s',
  'u s a',
  'united states',
  'united states of america',
  'united states us',
  'en us',
  'hoa ky',
])

function number(value, type) {
  let s = String(value ?? '')
    .trim()
    .replace(/[\s\u00a0]/g, '')
  const percent = type === 'ctr' && s.endsWith('%')
  if (percent) s = s.slice(0, -1)
  const count = ['clicks', 'impressions', 'volume'].includes(type)
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) && (count || s.includes('.'))) s = s.replaceAll(',', '')
  else if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.')
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(s)) return null
  let n = Number(s)
  if (!Number.isFinite(n) || (count && !Number.isSafeInteger(n))) return null
  if (type === 'ctr') {
    if (percent || n > 1) n /= 100
    if (n > 1) return null
  }
  if (type === 'position' && !n) return null
  return n
}

// Ignore scheme, www, fragments and campaign tags. Keep path case and real
// query parameters: e.g. ?sign=aries and ?sign=leo can be different owners.
function pageRef(raw, base) {
  if (!raw?.trim()) return null
  try {
    const url = new URL(raw.trim(), base)
    if (!['http:', 'https:'].includes(url.protocol)) return null
    const host = url.host.replace(/^www\./, '')
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.*|gclid|fbclid|msclkid)$/i.test(key)) url.searchParams.delete(key)
    }
    url.searchParams.sort()
    return { host, key: host + url.pathname.replace(/\/+$/, '') + url.search }
  } catch {
    return null
  }
}

function metrics(rows) {
  if (rows.length === 1) return rows[0]
  // A CSV split by date or device can contain multiple observations for
  // the same phrase. Don't add repeated monthly search-volume estimates.
  const sum = (key) =>
    rows.every((row) => row[key] != null) ? rows.reduce((n, row) => n + row[key], 0) : null
  const clicks = sum('clicks')
  const impressions = sum('impressions')
  function weighted(key) {
    if (rows.every((row) => row[key] === rows[0][key])) return rows[0][key]
    if (!impressions || rows.some((row) => row[key] == null && row.impressions)) return null
    return rows.reduce((n, row) => n + row[key] * row.impressions, 0) / impressions
  }
  const volumes = new Set(rows.map((row) => row.volume).filter((v) => v != null))
  const ctr = impressions && clicks != null && clicks <= impressions ? clicks / impressions : weighted('ctr')
  return {
    clicks,
    impressions,
    ctr,
    position: weighted('position'),
    volume: volumes.size === 1 ? [...volumes][0] : null,
  }
}

/** Parse an already US-filtered export locally. With a country column we enforce
 * that filter again. Other URLs can provide collision evidence, never metrics. */
export function parseQueries(csvString, targetUrl, scope = 'page') {
  if (typeof csvString !== 'string' || !csvString.trim())
    throw new Error('Tệp CSV trống. Hãy chọn tệp truy vấn có dữ liệu.')
  const input = csvString.trimStart().replace(/^sep=[,;\t]\r?\n/i, '')
  const { data, errors } = Papa.parse(input, {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', ';', '\t'],
  })
  if (errors.some((e) => e.type === 'Quotes'))
    throw new Error('Dấu ngoặc kép trong CSV không khớp. Hãy xuất lại tệp CSV ở dạng UTF-8.')
  const headerRow = data
    .slice(0, 10)
    .findIndex((row) => row.some((cell) => columns.query.includes(label(cell))))
  if (headerRow === -1)
    throw new Error(
      'Không tìm thấy cột truy vấn. Cần Top queries, Query, Grounding queries hoặc Keyword trong tệp CSV UTF-8.',
    )
  const headers = data[headerRow].map(label)
  const index = Object.fromEntries(
    Object.entries(columns).map(([field, aliases]) => [field, headers.findIndex((h) => aliases.includes(h))]),
  )
  const target = pageRef(targetUrl)
  const records = new Map()
  let usRows = 0
  for (const row of data.slice(headerRow + 1)) {
    if (row.length > headers.length)
      throw new Error(
        'Một dòng CSV có thừa cột. Hãy kiểm tra dấu phân cách và đặt số có dấu phẩy trong ngoặc kép.',
      )
    const query = queryKey(row[index.query])
    if (!query) continue
    if (index.country !== -1) {
      // Keep “Mỹ” distinct from MY (Malaysia) before removing accents.
      const country = queryKey(row[index.country])
      if (country !== 'mỹ' && !usMarkets.has(label(country))) continue
    }
    usRows++
    const page = pageRef(row[index.page], targetUrl)
    if (index.page !== -1 && target && page?.host !== target.host) continue
    if (!records.has(query)) records.set(query, { owners: new Set(), rows: [] })
    const record = records.get(query)
    if (page) record.owners.add(page.key)
    if (scope !== 'domain' && target && page && target.key !== page.key) continue
    const values = {}
    for (const type of ['clicks', 'impressions', 'position', 'ctr', 'volume'])
      values[type] = number(row[index[type]], type)
    record.rows.push(values)
  }
  const result = []
  for (const [query, { owners, rows }] of records) {
    if (rows.length) result.push({ query, ...metrics(rows), cannibalization: owners.size > 1 })
  }
  if (!result.length) {
    if (!usRows && index.country !== -1)
      throw new Error('Không có truy vấn thuộc thị trường Mỹ (US) trong tệp này.')
    if (target && index.page !== -1)
      throw new Error('Không có truy vấn cho URL này. Hãy kiểm tra cột Page và bộ lọc quốc gia Mỹ.')
    throw new Error('Không có dòng truy vấn hợp lệ trong CSV.')
  }
  return result
}

const fields = [
  'Topic Pillar',
  'Cluster ID',
  'Primary Keyword',
  'Secondary Keywords',
  'Query Fan-Out Sub-Queries',
  'US Search Vol & Trend',
  'KD & SERP Features',
  'GSC Impr / Pos / CTR',
  'Search Intent & Page Type',
  'Target URL (Owner)',
  'Cannibalization Flag',
  'Action & Priority Score',
  'Information Gain Angle',
  'Multi-Platform & Prompt Tracking',
]

function statsCells({ stats, primary }) {
  if (!stats) return ['', '', '']
  const query = queryKey(primary) === queryKey(stats.query) ? '' : ` [${stats.query}]`
  const volume = stats.volume != null ? `${stats.volume}${query}` : ''
  const gsc = [stats.impressions, stats.position, stats.ctr].every((v) => v == null)
    ? ''
    : `${stats.impressions ?? '—'} / ${stats.position == null ? '—' : +stats.position.toFixed(2)} / ${stats.ctr == null ? '—' : `${+(stats.ctr * 100).toFixed(2)}%`}${query}`
  // Without a query × page export there is no evidence for a negative flag.
  return [volume, gsc, stats.cannibalization ? `Kiểm tra nhiều URL${query}` : '']
}

export function keywordCSV(groups, url) {
  const rows = groups.map((g, i) => {
    const [volume, gsc, flag] = statsCells(g)
    return [
      g.topic,
      `C${String(i + 1).padStart(2, '0')}`,
      g.primary,
      g.secondary.join(' | '),
      g.questions.join(' | '),
      volume,
      '',
      gsc,
      g.intent,
      url,
      flag,
      `${g.priority} · ${g.placement}: ${g.action}`,
      g.angle,
      g.channels,
    ]
  })
  // Quoting alone does not prevent a spreadsheet from evaluating untrusted
  // page titles and query strings, even when preceded by invisible spaces.
  const formula = /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]|^[\t\r\n]/u
  return '\uFEFF' + Papa.unparse({ fields, data: rows }, { escapeFormulae: formula, newline: '\r\n' })
}

// Keep market filters, numeric conversion and weighted aggregation consistent across reports.
export { label, columns, usMarkets, number, pageRef, metrics }
