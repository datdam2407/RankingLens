import { test } from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import { demoSites } from '../src/example.js'
import { targets, parseList, scanSites, benchmark, siteLabel } from '../shared/compare.js'
import { queryKey, parseQueries } from '../shared/queries.js'
import {
  keywordMatrix,
  topQueries,
  filterMatrix,
  leaders,
  keywordComparisonCSV,
  comparisonCSV,
} from '../shared/competitiveKeywords.js'
import { rankedKeywords } from '../server/metrics.js'

const row = (url) => ({ url })
test('bulk input accepts vs, mixed protocols, pasted lines and meaningful query parameters', () => {
  const values = targets(
    parseList(
      'alpha.example vs http://www.beta.example/ VS https://gamma.example/\nalpha.example/?page=2#test',
    ).map(row),
  )
  assert.equal(values.length, 4)
  assert.equal(values[1].url, 'http://www.beta.example/')
  assert.equal(siteLabel(values[3].url), 'alpha.example?page=2')
  assert.throws(
    () => targets([row('http://alpha.example'), row('www.alpha.example/?utm_medium=test#hi')]),
    /trùng/,
  )
  assert.throws(() => targets([row('alpha.example')]), /2 đến 6/)
  assert.throws(() => targets(Array.from({ length: 7 }, (_, n) => row(`site${n}.example`))), /2 đến 6/)
  assert.throws(() => targets([row('a.example'), row('https://name:pass@b.example')]))
})
test('only two simultaneous audits, preserve order, isolate failures and duplicate redirects', async () => {
  const rows = targets(Array.from({ length: 5 }, (_, i) => row(`s${i}.example`)))
  const fixture = demoSites()[0].report
  let count = 0,
    peak = 0
  const events = []
  const results = await scanSites(
    rows,
    async (url) => {
      count++
      peak = Math.max(count, peak)
      await new Promise((r) => setTimeout(r, url === rows[0].url ? 15 : 2))
      count--
      if (url === rows[2].url) throw new Error('offline')
      return { ...fixture, url: url === rows[3].url ? rows[1].url : url }
    },
    new AbortController().signal,
    (n) => events.push(n),
  )
  assert.equal(peak, 2)
  assert.deepEqual(events, [1, 2, 3, 4, 5])
  assert.deepEqual(
    results.map((s) => s.url),
    rows.map((s) => s.url),
  )
  assert.ok(results[2].error)
  assert.ok(results[3].error)
  assert.equal(benchmark(results).results.length, 3)
})
test('aborted jobs never overwrite reports or enqueue remaining pages', async () => {
  const c = new AbortController()
  let calls = 0
  await assert.rejects(
    () =>
      scanSites(
        demoSites().map((s) => row(s.url)),
        async () => {
          calls++
          c.abort()
        },
        c.signal,
      ),
    { name: 'AbortError' },
  )
  assert.equal(calls, 1)
})
test('in-browser reports can be compared with no network at all', async () => {
  let calls = 0
  const results = await scanSites(
    demoSites(),
    () => {
      calls++
    },
    new AbortController().signal,
  )
  assert.equal(calls, 0)
  assert.equal(results[0].queries.length, 3)
  const bench = benchmark(results)
  assert.ok(bench.results.every((r) => r.strengths.length))
  assert.ok(bench.results[0].actions.some((c) => c.id === 'h1' && c.better.length === 2))
  const output = Papa.parse(comparisonCSV(bench, Array(8).fill('pillar'))).data
  assert.equal(output.length, 4)
  assert.ok(output.every((r) => r.length === 16))
  assert.equal(output[1][1], 'Giả lập')
})
test('equal evidence gives equal scores and no false champion; limits apply even outside intersection', () => {
  const sites = demoSites().slice(0, 2)
  const check = { id: 'h1', status: 'pass', pillar: 1 }
  sites[0].report.checks = [check, { id: 'indexability', status: 'fail', pillar: 2 }]
  sites[1].report.checks = [check, { id: 'indexability', status: 'unknown', pillar: 2 }]
  const common = benchmark(sites)
  assert.equal(common.count, 1)
  assert.equal(common.results[0].score, 35)
  assert.equal(common.results[1].score, 100)
  assert.equal(common.results[0].strengths.length, 0)
  assert.equal(common.results[1].actions.length, 0)
  sites[0].report.checks[1].id = 'web-risk'
  assert.equal(benchmark(sites).results[0].score, 0)
  sites[0].report.checks = []
  assert.equal(benchmark(sites), null)
  assert.equal(benchmark([sites[1]]), null)
})
test('US CSV page scope and hostname scope filter other hosts and countries', () => {
  const csv =
    'Keyword,Current rank,Volume,Page,Country\nOrbit map,2,360,https://orbit.example/,US\nSolar wave,4,400,/wave,US\nWrong,3,200,https://else.example/,US\nUK wave,1,50,/uk,GB'
  const target = 'https://orbit.example/'
  assert.equal(parseQueries(csv, target).length, 1)
  const rows = parseQueries(csv, target, 'domain')
  assert.equal(rows.length, 2)
  assert.equal(rows[1].position, 4)
})
test('normalizes case, identifies common, unique, missing and weaker rankings without treating zero as unknown', () => {
  const sites = demoSites()
  sites[1].queries[0].query = '  Daily    HOROSCOPE  '
  const matrix = keywordMatrix(sites)
  const keys = (filter) => filterMatrix(matrix, { filter, focus: 0 }).map((r) => r.query)
  assert.equal(matrix.length, 5)
  assert.equal(keys('overlap').length, 3)
  assert.deepEqual(keys('missing').sort(), ['free birth chart', 'love compatibility'])
  assert.deepEqual(keys('behind').sort(), ['daily horoscope', 'moon sign'])
  assert.deepEqual(
    filterMatrix(matrix, { filter: 'unique', focus: 1 }).map((r) => r.query),
    ['free birth chart'],
  )
  assert.deepEqual(leaders([{ clicks: 0 }, null, { clicks: 5 }], 'clicks'), [2])
  assert.deepEqual(leaders([{ position: 2 }, { position: 2 }, { position: 8 }], 'position'), [0, 1])
  assert.deepEqual(leaders([{ clicks: 5 }, null], 'clicks'), [])
  assert.deepEqual(leaders([{ volume: 100 }, { volume: 5 }], 'volume'), [])
})
test('neither demand nor editorial ideas are traffic; HTML phrases are separately attributed', () => {
  assert.deepEqual(
    topQueries([
      { query: 'high demand', volume: 999999 },
      { query: 'no clicks', clicks: 0, position: 11 },
    ]),
    [],
  )
  const sites = demoSites().map((s) => ({ ...s, queries: [] }))
  assert.equal(keywordMatrix(sites).length, 0)
  const html = keywordMatrix(sites, true)
  assert.ok(html.some((r) => r.query === 'daily horoscope' && r.entries[0].where.includes('Title')))
  assert.ok(!html.some((r) => r.query === 'free birth chart'))
  assert.ok(!html.some((r) => r.entries.some((e) => e?.clicks != null)))
})
test('export escapes formulas and identifies missing observations', () => {
  const sites = demoSites()
  sites[0].queries = [{ query: '=2+3', clicks: 0 }]
  const rows = keywordMatrix(sites).filter((r) => r.query === queryKey('=2+3'))
  const csv = Papa.parse(keywordComparisonCSV(sites, rows, false)).data
  assert.equal(csv[1][0], "'=2+3")
  assert.equal(csv[1][5], '0')
  assert.equal(csv[2][5], '')
  assert.equal(csv[2][3], 'Chưa ghi nhận')
})
test('ranking provider is opt-in, ignores non-organic data, sends only approved hostname and never invents clicks', async (t) => {
  const keys = ['ENABLE_RANKINGS', 'DATAFORSEO_AUTH']
  const old = keys.map((k) => process.env[k])
  t.after(() =>
    keys.forEach((k, i) => {
      if (old[i] === undefined) delete process.env[k]
      else process.env[k] = old[i]
    }),
  )
  let calls = 0
  const item = (type, rank_group) => ({
    keyword_data: { keyword: 'Moon Sky', keyword_info: { search_volume: 200 } },
    ranked_serp_element: { serp_item: { type, rank_group } },
  })
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    calls++
    const [params] = JSON.parse(options.body)
    assert.equal(params.target, 'sample.example')
    assert.equal(params.location_code, 2840)
    assert.ok(!('keywords' in params))
    assert.ok(!('url' in params))
    return Response.json({
      tasks: [
        {
          status_code: 20000,
          result: [{ items: [item('organic', 7), item('paid', 1), item('organic', 4)] }],
        },
      ],
    })
  })
  process.env.DATAFORSEO_AUTH = 'test-only'
  process.env.ENABLE_RANKINGS = 'false'
  const signal = AbortSignal.timeout(1000)
  assert.ok((await rankedKeywords('sample.example', signal)).error)
  process.env.ENABLE_RANKINGS = 'true'
  assert.ok((await rankedKeywords('sample.example/page?private=1', signal)).error)
  const result = await rankedKeywords('sample.example', signal)
  assert.equal(calls, 1)
  assert.equal(result.queries.length, 1)
  assert.equal(result.queries[0].position, 4)
  assert.equal(result.queries[0].clicks, null)
})
