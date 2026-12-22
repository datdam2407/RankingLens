import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzePerformance,
  inRank,
  parsePerformance,
  parseSerp,
  performanceCSV,
  readSerp,
  rowLimit,
  samplePerformance,
  serpMovements,
  serpType,
} from '../shared/performance.js'
import { loadPerformance } from '../server/performance.js'

const rows = (csv) => parsePerformance(csv).rows

test('US only, strict query keys, weighted positions, recalculated CTR and real competing URL evidence', () => {
  const input = parsePerformance(`\uFEFFQuery,Page,Country,Clicks,Impressions,CTR,Position
  HIKING  Boots ,https://EXAMPLE.org/boots/?utm_medium=search,usa,5,100,6%,5
hiking boots,http://www.example.org/boots#test,US,7,300,2%,9
hiking boots,https://example.org/hiking,United States,4,100,4%,13
hiking boots,https://another.example.org/boots,US,10,130,7%,10
hiking boot,https://example.org/boot,US,1,20,5%,1
hiking boots,https://example.org/silent,US,0,0,,
hiking boots,https://example.org/outside,MY,8,100,8%,7`)
  assert.equal(input.excluded, 1)
  assert.deepEqual(input.rows[0], {
    query: 'hiking boots',
    page: 'https://example.org/boots/?utm_medium=search',
    clicks: 5,
    impressions: 100,
    ctr: 0.05,
    position: 5,
  })
  const report = analyzePerformance(input.rows)
  assert.equal(report.grain, 'pairs')
  assert.equal(report.queries.length, 3)
  assert.equal(report.collisions.length, 1)
  const collision = report.collisions[0]
  assert.equal(collision.activeCount, 2)
  assert.equal(collision.winner, input.rows[0].page)
  assert.equal(collision.current.position, 9)
  assert.equal(collision.current.clicks, 16)
  assert.equal(report.pages[0].winner, 'hiking boots')
  assert.deepEqual(report.pages[0].current, { clicks: 12, impressions: 400, ctr: 0.03, position: 8 })
})

test('localized TSV/semicolon exports and standard page/query-only reports keep their original grain', () => {
  const query = rows(`Truy vấn hàng đầu\tLượt nhấp\tLượt hiển thị\tCTR\tVị trí\tQuốc gia
Rừng\t5\t1,000\t0,5%\t3,25\tMỹ
Bỏ qua\t2\t9\t20%\t5,2\tVN`)
  assert.deepEqual(query, [
    { query: 'rừng', page: '', clicks: 5, impressions: 1000, ctr: 0.005, position: 3.25 },
  ])
  const previous = rows('Top queries,Clicks,Impressions,CTR,Position\nrừng,9,1500,0.6%,2.4')
  assert.equal(analyzePerformance(query, previous).queries[0].clicksDelta, -4)
  const page = rows(
    'sep=;\r\nTop pages;Clicks;Impressions;CTR;Position\r\nhttps://example.org;0;10;0%;12,4',
  )
  assert.equal(page[0].query, '')
  assert.equal(page[0].position, 12.4)
  assert.equal(analyzePerformance(page).queries.length, 0)
  assert.equal(analyzePerformance(query).collisions.length, 0)
  assert.throws(() => analyzePerformance(page, query), /cùng loại bảng/)
})

test('reject malformed/unusable reports instead of inventing measurements', () => {
  for (const csv of [
    '',
    'URL\nexample.org',
    'Country,Clicks\nUS,10',
    'Page,Clicks\n/test,12',
    'Page,Clicks\njavascript:alert(0),1',
    'Page,Clicks\nhttps://user@example.org/,1',
    'Query,Country,Clicks\nhello,CA,2',
    'Query,Clicks\nword,1,2',
    'Query,Clicks\nword,-2',
    'Query,CTR\nword,120%',
    'Query,Position\nword,0',
    'Query,Clicks,Clicks\nword,1,1',
    'Query,Clicks,Impressions\nword,9,8',
    'Query,Clicks\n"word,2',
    'Query,Page,Clicks\nword,,1',
    'Query,Clicks\nword,',
  ])
    assert.throws(() => parsePerformance(csv), Error)
})

test('absent rows are not zero; gaps and measured Top 30 exits have different filters', () => {
  const current = rows('Page,Clicks,Position\nhttps://example.org/a,0,31\nhttps://example.org/b,2,3')
  const previous = rows('Page,Clicks,Position\nhttps://example.org/a,21,18\nhttps://example.org/c,18,8')
  const report = analyzePerformance(current, previous)
  assert.equal(report.declines.length, 1)
  assert.equal(report.declines[0].clicksDelta, -21)
  assert.equal(report.declines[0].movement, -13)
  for (const range of ['lost', 'down'])
    assert.deepEqual(
      report.pages.filter((r) => inRank(r, range)),
      report.declines,
    )
  const missing = report.pages.find((r) => inRank(r, 'missing'))
  assert.equal(missing.clicksDelta, null)
  assert.equal(missing.movement, null)
  assert.equal(missing.name, 'https://example.org/c')
  for (const range of ['3', '10', '30'])
    assert.equal(report.pages.filter((r) => inRank(r, range)).length, 1)
  assert.equal(analyzePerformance(current).declines.length, 0)
})

test('weighted CTR without clicks; missing components never become sums or unweighted means', () => {
  const input = rows('Query,Impressions,CTR,Position\nterm,100,10%,2\nterm,300,20%,8')
  assert.deepEqual(analyzePerformance(input).current, {
    clicks: null,
    impressions: 400,
    ctr: 0.175,
    position: 6.5,
  })
  const sparse = rows('Query,Clicks,Impressions,Position\nterm,,20,4\nterm,2,,5')
  assert.deepEqual(analyzePerformance(sparse).current, {
    clicks: null,
    impressions: null,
    ctr: null,
    position: null,
  })
})

test('CSV snapshots are formula-safe, reimportable, and keep demo provenance', () => {
  const { current, previous } = samplePerformance()
  const demo = parsePerformance(performanceCSV(current.rows, true))
  assert.equal(demo.sample, true)
  assert.deepEqual(demo.rows, current.rows)
  const report = analyzePerformance(current.rows, previous.rows)
  assert.ok(report.collisions.length && report.emerging.length && report.declines.length)
  assert.ok(report.queries.some((row) => inRank(row, 'up')))
  const input = rows('Top queries,Clicks\n"=SUM(1,2)",3\n@term,1')
  const output = performanceCSV(input)
  assert.match(output, /'=sum/)
  assert.match(output, /'@term/)
  assert.deepEqual(rows(output), input)
  assert.deepEqual(
    analyzePerformance(input, rows(output)).queries.map((row) => row.clicksDelta),
    [0, 0],
  )
})

test('organic snapshots validate the source and compare only matching queries and normalized URLs', () => {
  const snapshot = (query, items) =>
    readSerp({ type: serpType, capturedAt: '2026-07-09T12:00:00Z', results: [{ query, items }] })
  const before = snapshot('Day Hike', [
    { page: 'https://example.org/trail?gclid=abc', rank: 7 },
    { page: 'https://example.org/old', rank: 11 },
  ])
  const after = snapshot('day hike', [
    { page: 'https://example.org/trail/', rank: 3 },
    { page: 'https://example.org/new', rank: 8 },
  ])
  const result = serpMovements(after.results[0], before)
  assert.equal(result.compared, true)
  assert.deepEqual(
    result.rows.map((row) => row.movement),
    [4, null, null],
  )
  assert.equal(result.rows.filter((row) => inRank(row, 'missing')).length, 1)
  assert.equal(serpMovements({ ...after.results[0], query: 'day hikes' }, before).compared, false)
  assert.throws(() => readSerp({ ...before, type: 'gsc' }))
  assert.throws(() => snapshot('word', [{ page: 'https://example.org', rank: 31 }]))
  assert.throws(() => snapshot('word', [{ page: 'file:///a', rank: 1 }]))
  assert.throws(() => readSerp({ ...before, results: [...before.results, ...before.results] }))
  assert.throws(() => readSerp({ ...before, capturedAt: null }))
})

test('local CSV, TSV and saved JSON keep organic ranks separate from GSC averages', (t) => {
  const calls = fixture(t, {})
  const csv = `\uFEFFQuery,Rank,URL
"Boots, Hiking",30,https://example.org/boots
"boots,  hiking",1,https://example.org/boots/#detail
Trail,3,https://example.org/trail
Guide,1,https://example.org/guide
City,1,https://example.org/city`
  const current = parseSerp(csv, '2026-07-09T07:30:00-07:00')
  assert.equal(current.capturedAt, '2026-07-09T14:30:00.000Z')
  assert.equal(current.type, serpType)
  assert.equal(current.results.length, 4)
  assert.deepEqual(current.results[0], {
    query: 'boots, hiking',
    items: [
      { page: 'https://example.org/boots/', rank: 1 },
      { page: 'https://example.org/boots', rank: 30 },
    ],
  })
  const previous = parseSerp('url\tQUERY\trank\nhttps://example.org/boots\tBoots, Hiking\t9', '2026-06-05')
  const restored = parseSerp(JSON.stringify(previous), '')
  assert.deepEqual(restored, previous)
  const comparison = serpMovements(current.results[0], restored)
  assert.equal(comparison.rows.length, 1)
  assert.equal(comparison.rows[0].movement, 8)
  assert.throws(() => parsePerformance(csv), /Top 30/)
  assert.equal(calls.length, 0)
})

test('Top 30 rejects ambiguous sources, missing data, bad URLs and duplicate or invalid ranks', () => {
  for (const input of [
    '',
    '{',
    '{}',
    'Query,Rank,URL',
    'Query,Position,Page\nword,4,https://example.org/',
    'Query,Rank,Rank\nword,4,https://example.org/',
    'Query,Rank,URL\nword,1',
    'Query,Rank,URL\n,3,https://example.org/',
    'Query,Rank,URL\nword,4,file:///a',
    'Query,Rank,URL\nword,4,https://user@example.org/',
    'Query,Rank,URL\nword,1,https://example.org/a\nWORD,1,https://example.org/b',
  ])
    assert.throws(() => parseSerp(input))
  for (const rank of ['0', '31', '-1', '1.5', '1e1', ''])
    assert.throws(() => parseSerp(`Query,Rank,URL\nword,${rank},https://example.org/`))
  assert.throws(() => parseSerp('Query,Rank,URL\nword,3,https://example.org/', ''), /thời điểm/)
})

// No test uses network access or configured credentials.
function fixture(t, env, fake) {
  const original = process.env
  process.env = env
  t.after(() => {
    process.env = original
  })
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body)
    calls.push({ url, options, body })
    return { ok: true, json: async () => fake(body) }
  })
  return calls
}

const mockGsc = {
  ENABLE_GSC_REPORTS: 'true',
  GSC_PROPERTY: 'sc-domain:example.org',
  GSC_ACCESS_TOKEN: 'mock',
}

test('GSC requires both server configuration and explicit confirmation', async (t) => {
  const calls = fixture(t, { ...mockGsc })
  for (const confirm of [false, undefined, 'true', 1])
    assert.ok((await loadPerformance({ confirm })).error)
  for (const setting of Object.keys(mockGsc)) {
    process.env = { ...mockGsc, [setting]: '' }
    assert.ok((await loadPerformance({ confirm: true })).error)
  }
  assert.equal(calls.length, 0)
})

test('GSC reads only configured property, two adjacent 28-day periods, by page, US, final, capped', async (t) => {
  const item = {
    keys: ['Day Hike', 'https://example.org/guide'],
    clicks: 3,
    impressions: 30,
    ctr: 0.1,
    position: 2.8,
  }
  const batch = Array(25000).fill(item)
  const calls = fixture(t, { ...mockGsc }, () => ({ rows: calls.length <= 2 ? batch : [item] }))
  const result = await loadPerformance({ confirm: true, property: 'other', rows: ['private'] })
  assert.deepEqual(
    calls.map((c) => c.body.startRow),
    [0, 25000, 0],
  )
  assert.equal(result.current.rows.length, rowLimit)
  assert.equal(result.current.capped, true)
  assert.equal(result.previous.capped, false)
  assert.equal(result.previous.rows[0].query, 'day hike')
  const days = (a, b) => (Date.parse(a) - Date.parse(b)) / 86400000
  for (const period of [result.current, result.previous]) assert.equal(days(period.end, period.start), 27)
  assert.equal(days(result.current.start, result.previous.end), 1)
  for (const { url, body, options } of calls) {
    assert.equal(
      url,
      'https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.org/searchAnalytics/query',
    )
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer mock')
    assert.equal(options.body.includes('private'), false)
    assert.equal(body.dataState, 'final')
    assert.equal(body.type, 'web')
    assert.deepEqual(body.dimensions, ['query', 'page'])
    assert.equal(body.dimensionFilterGroups[0].filters[0].expression, 'usa')
  }
})
