import test from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import {
  exampleSource,
  expandKeywords,
  isQuestion,
  localSource,
  mergeResearch,
  parseResearch,
  providerSource,
  publicKeywords,
  reportKeywords,
  researchCsv,
  splitKeywords,
  tools,
} from '../shared/research.js'
import { researchKeywords } from '../server/research.js'

// All examples are synthetic. No application data, files, or live APIs are used.
test('local suggestions are distinct, US English, and never carry fabricated measurements', () => {
  const seeds = splitKeywords('Ceramic mug, ceramic   MUG\nCafé mug')
  assert.deepEqual(seeds, ['ceramic mug', 'café mug'])
  const rows = expandKeywords(seeds)
  assert.ok(rows.some((r) => isQuestion(r.keyword)))
  assert.ok(rows.some((r) => r.keyword.includes('in the us')))
  assert.ok(
    rows.every((r) => r.sources.includes(localSource) && r.volume == null && r.kd == null && r.cpc == null),
  )
  assert.throws(() => expandKeywords([]))
})

test('the report adapter selects related exact phrases; never takes a synthetic report or URL', () => {
  const report = {
    source: 'html',
    url: 'https://example.invalid/',
    groups: [
      {
        primary: 'Ceramic mug',
        volumeUS: 200,
        secondary: ['handmade mug'],
        questions: ['How to glaze a mug?'],
      },
    ],
    queries: [
      { query: 'ceramic mug', clicks: 0, impressions: 10 },
      { query: 'tea pot', volume: 30 },
    ],
  }
  const list = reportKeywords(report, ['mug'])
  assert.equal(list.length, 3)
  assert.equal(list[0].volume, 200)
  assert.equal(list[0].clicks, 0)
  assert.equal(list[1].volume, undefined)
  assert.ok(!JSON.stringify(list).includes('example.invalid'))
  assert.equal(reportKeywords(report, []).length, 4)
  assert.deepEqual(reportKeywords({ ...report, source: 'example' }, []), [])
})

test('Planner accepts UTF-8 BOM, date preamble, tab delimiters, ads columns and USD', () => {
  const data =
    '\uFEFFKeyword Stats 2026\r\nJanuary 1, 2025 - December 31, 2025\r\n' +
    'Keyword\tCurrency\tAvg. monthly searches\tCompetition\tCompetition (indexed value)\tTop of page bid (low range)\tAvg. CPC\tSearches: Jan 2025\tSearches: Feb 2025\r\n' +
    'Ceramic Mug\tUSD\t2,100\tHigh\t90\t$2.40\t$1.35\t500\t1,000\r\n' +
    'travel mug\tVND\t10K – 100K\tMedium\t40\t500\t5600\t\t'
  const { rows } = parseResearch(data)
  assert.equal(rows[0].by.volume, tools.planner)
  assert.equal(rows[0].volume, 2100)
  assert.equal(rows[0].cpc, 1.35)
  assert.equal(rows[0].kd, undefined)
  assert.deepEqual(rows[0].trend.values, [500, 1000])
  assert.equal(rows[1].cpc, undefined)
  assert.equal(rows[1].volume, undefined)
  assert.equal(rows[1].kd, undefined)
  const { rows: bidOnly } = parseResearch('Keyword,Top of page bid (high range),Competition\nmug,4.2,0.87')
  assert.equal(bidOnly[0].cpc, undefined)
  assert.equal(bidOnly[0].kd, undefined)
})

test('GSC attribution is independent of demand; matching is case-insensitive, not fuzzy', () => {
  const original = parseResearch(
    'Keyword,Volume,KD,CPC (USD),Intent\nceramic mug,"2,100",27,1.25,Commercial',
  ).rows
  const gsc = parseResearch(
    'Top queries,Clicks,Impressions,CTR,Position\nCERAMIC MUG,3,30,10%,5\nmug,1,100,1%,8.6',
  ).rows
  const merged = mergeResearch(original, gsc)
  assert.deepEqual(merged[0].sources, ['CSV/TSV', tools.gsc])
  assert.equal(merged[0].by.volume, 'CSV/TSV')
  assert.equal(merged[0].by.clicks, tools.gsc)
  assert.equal(merged[0].volume, 2100)
  assert.equal(merged[0].ctr, 0.1)
  assert.equal(merged[0].position, 5)
  assert.equal(merged[0].kd, 27)
  assert.equal(merged[1].volume, undefined)
  assert.equal(mergeResearch(merged, gsc)[0].clicks, 3)
  assert.equal(original[0].clicks, undefined)
})

test('Vietnamese GSC columns and semicolon-delimited decimal commas', () => {
  const input =
    'Truy vấn hàng đầu;Số lần nhấp;Số lần hiển thị;CTR;Vị trí;Quốc gia\nmug;4;1.500;0,27%;9,5;Hoa Kỳ\nbowl;4;7;52%;3;VN'
  const { rows, skipped } = parseResearch(input)
  assert.equal(skipped, 1)
  assert.equal(rows[0].impressions, 1500)
  assert.equal(rows[0].ctr, 0.0027)
  assert.equal(rows[0].position, 9.5)
})

test('Semrush and Ahrefs exports: intent codes, zeroes, organic KD and exact source updates', () => {
  const semrush = parseResearch(
    'Keyword,Intent,Volume,Keyword Difficulty %,CPC (USD),Competitive Density,Trend\nmug,"I, C",1.2K,29%,0,0.93,"0.1,0.5,0.4"',
  ).rows
  const ahrefs = parseResearch(
    'Keyword\tCountry\tDifficulty\tVolume\tCPC\tGlobal volume\tParent Topic\nmug\tus\t0\t\t\t990000\tceramics',
  ).rows
  const [r] = mergeResearch(semrush, ahrefs, expandKeywords(['mug']))
  assert.deepEqual(r.sources, [tools.semrush, tools.ahrefs, localSource])
  assert.equal(r.volume, 1200)
  assert.equal(r.by.volume, tools.semrush)
  assert.equal(r.kd, 0)
  assert.equal(r.by.kd, tools.ahrefs)
  assert.equal(r.cpc, 0)
  assert.equal(r.intent, 'Thông tin / Thương mại')
  assert.deepEqual(r.trend.values, [0.1, 0.5, 0.4])
})

test('Trends time series and related scores are never monthly volume or ads CPC', () => {
  const series = parseResearch(
    'Category: All categories\n\nWeek,ceramic mug: (United States),mug: (United States)\n2026-01-01,0,50\n2026-01-08,<1,70\n2026-01-15,100,66',
  ).rows
  const related = parseResearch(
    'Related queries\n\nTOP\nceramic mug,100\n\nRISING\nmug,Breakout\ntravel mug,"+2,400%"',
  ).rows
  const merged = mergeResearch(series, related)
  assert.equal(merged.length, 3)
  assert.deepEqual(merged[0].trend.values, [0, null, 100])
  assert.equal(merged[0].related, 'Top · 100')
  assert.equal(merged[1].related, 'Tăng · Breakout')
  assert.equal(merged[2].related, 'Tăng · +2,400%')
  assert.ok(merged.every((r) => r.volume == null && r.cpc == null && r.sources[0] === tools.trends))
})

test('series from other markets cannot overwrite US measurements; GSC date charts are not keywords', () => {
  const series = 'Tháng,mug: (Hoa Kỳ),mug: (Canada)\n2025-01,9,90\n2025-02,23,85\n2025-03,130,67'
  const { rows, skipped } = parseResearch(series)
  assert.deepEqual(rows[0].trend.values, [9, 23, null])
  assert.equal(skipped, 1)
  assert.throws(() =>
    parseResearch('Date,Clicks,Impressions,CTR,Position\n2025-01,9,90,10%,4\n2025-02,3,30,10%,8'),
  )
})

test('source selection, malformed CSV, out-of-range KD, and synthetic re-import safeguards', () => {
  const [row] = parseResearch('Keyword,Search Volume,KD,CPC (EUR)\nceramic mug,0,120,2.99', 'moz').rows
  assert.deepEqual(row.sources, [tools.moz])
  assert.equal(row.kd, undefined)
  assert.equal(row.cpc, undefined)
  assert.equal(row.volume, 0)
  assert.throws(() => parseResearch('Unrelated,Data\nX,Y'))
  assert.throws(() => parseResearch('Keyword,KD\n"ceramic mug,10'))
  const demo = mergeResearch([{ keyword: 'mug', volume: 100, source: exampleSource }])
  assert.throws(() => parseResearch(researchCsv(demo)), /giả lập/)
})

test('export quotes CSV fields and neutralizes spreadsheet formulas, including invisible whitespace', () => {
  const rows = mergeResearch(
    ['=1+1', ' +2', '-3', '\t@SUM(1)', '\u200b=9', '＝9', 'a, "b"'].map((keyword) => ({
      keyword,
      source: 'CSV/TSV',
      clicks: 0,
    })),
  )
  const csv = researchCsv(rows)
  const decoded = Papa.parse(csv, { header: true }).data
  assert.ok(decoded.slice(0, -1).every((r) => r.Keyword.startsWith("'")))
  assert.equal(decoded.at(-1).Keyword, 'a, "b"')
  assert.equal(decoded.at(-1).Clicks, '0')
  assert.equal(decoded.at(-1).Volume, '')
})

test('billable input only allows short valid public keyword strings and at most 100 entries', () => {
  assert.deepEqual(publicKeywords(['Ceramic Mug', 'CERAMIC   mug', 'what is pottery?']), [
    'ceramic mug',
    'what is pottery?',
  ])
  for (const bad of [
    null,
    [],
    Array(101).fill('mug'),
    [42],
    ['https://example.invalid'],
    ['abc.invalid'],
    ['name@example.invalid'],
    ['mug\ncontents'],
    ['mug 123-456-7890'],
    ['a'.repeat(81)],
    ['12345'],
  ]) {
    assert.throws(() => publicKeywords(bad))
  }
})

test('paid lookup is disabled unless explicitly configured and confirmed; only validated seeds leave the server', async (t) => {
  const originalEnvironment = process.env
  process.env = {}
  t.after(() => {
    process.env = originalEnvironment
  })
  const incoming = { keywords: ['Ceramic mug', 'ceramic mug', 'pottery'], confirm: true }
  const mock = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      status_code: 20000,
      tasks: [
        {
          status_code: 20000,
          result: [
            {
              items: [
                {
                  keyword: 'ceramic mug',
                  keyword_info: {
                    search_volume: 120,
                    cpc: 0,
                    competition: 0.96,
                    monthly_searches: [
                      { month: 1, year: 2026, search_volume: 85 },
                      { month: 12, year: 2025, search_volume: 50 },
                    ],
                  },
                  keyword_properties: { keyword_difficulty: 21 },
                  search_intent_info: { main_intent: 'commercial' },
                },
                { keyword: 'pottery', keyword_info: { competition: 0.99 } },
                { keyword: 'unrequested', keyword_info: { cpc: 8 } },
              ],
            },
          ],
        },
      ],
    }),
  }))
  assert.ok((await researchKeywords(incoming)).error)
  process.env.DATAFORSEO_AUTH = 'synthetic'
  assert.ok((await researchKeywords(incoming)).error)
  process.env.ENABLE_KEYWORD_RESEARCH = 'true'
  for (const body of [
    null,
    { ...incoming, confirm: 'true' },
    { ...incoming, files: ['ignored'] },
    { ...incoming, domain: 'example.invalid' },
    { ...incoming, keywords: ['example.invalid'] },
  ]) {
    assert.ok((await researchKeywords(body)).error)
  }
  assert.ok((await researchKeywords(incoming, AbortSignal.abort())).error)
  assert.equal(mock.mock.callCount(), 0)
  const { rows } = await researchKeywords(incoming, new AbortController().signal)
  assert.equal(mock.mock.callCount(), 1)
  const [url, options] = mock.mock.calls[0].arguments
  assert.equal(url, 'https://api.dataforseo.com/v3/dataforseo_labs/google/keyword_overview/live')
  assert.equal(options.redirect, 'error')
  assert.deepEqual(JSON.parse(options.body), [
    { keywords: ['ceramic mug', 'pottery'], language_code: 'en', location_code: 2840 },
  ])
  assert.equal(rows.length, 2)
  assert.equal(rows[0].by.kd, providerSource)
  assert.equal(rows[0].kd, 21)
  assert.equal(rows[0].cpc, 0)
  assert.equal(rows[0].intent, 'Thương mại')
  assert.deepEqual(rows[0].trend.values, [50, 85])
  assert.equal(rows[1].kd, undefined)
  mock.mock.mockImplementation(async () => {
    throw new Error('synthetic provider details')
  })
  assert.doesNotMatch((await researchKeywords(incoming)).error, /synthetic/)
})
