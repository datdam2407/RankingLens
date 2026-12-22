import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import Papa from 'papaparse'
import { scanWebsite, inspectionService, discoverMaps } from '../server/siteScan.js'
import { ChallengeError } from '../server/network.js'
import { parseMap, indexVerdict } from '../shared/siteReport.js'
import { crossPages, groupTraffic, topicCSV, siteCSV } from '../shared/siteAnalysis.js'

// All requests in this suite are synthetic, including URL Inspection.
const root = 'https://www.example.org/'
const list = (...paths) =>
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<url><loc>${root}${path}</loc><lastmod>2026-01-20</lastmod><image:image><image:loc>${root}banner.png</image:loc></image:image></url>`).join('')}</urlset>`
const index = (...links) =>
  `<sitemapindex>${links.map((link) => `<sitemap><loc>${root}${link}</loc></sitemap>`).join('')}</sitemapindex>`
function fixture(maps, advertised = [], respond = () => '<html><head><title>Example</title></head></html>') {
  const calls = []
  const policy = {
    rules: { getSitemaps: () => advertised },
    response: { text: 'User-agent: *\nAllow: /', status: 200, url: root + 'robots.txt' },
  }
  const session = {
    policy: async () => policy,
    async get(url, opts) {
      assert.equal(opts.originOnly, new URL(root).origin)
      const path = url.slice(root.length)
      calls.push(path)
      const body = Object.hasOwn(maps, path) ? maps[path] : await respond(path)
      const buffer = Buffer.from(body ?? '')
      return {
        status: body == null ? 404 : 200,
        buffer,
        bytes: buffer.length,
        headers: {},
        text: buffer.toString(),
        url,
        type: 'text/html',
        redirects: [],
        ttfb: 120,
        protocol: 'HTTP/2',
      }
    },
  }
  return { session, policy, calls }
}

test('200 distinct pages: multiple declared/index/gz maps, cyclic child, duplicates, SEO gates, and one isolated 404', async () => {
  const urls = Array.from({ length: 200 }, (_, i) => `guides/${i}`)
  const { session, calls } = fixture(
    {
      'sitemap.xml': index('a.xml', 'nested.xml', 'a.xml'),
      'a.xml': list(...urls.slice(0, 90)),
      'nested.xml': index('sitemap.xml', 'b.xml.gz'),
      'b.xml.gz': gzipSync(list(...urls.slice(90, 170))),
      'more.xml': list(...urls.slice(169)),
    },
    [root + 'more.xml', root + 'sitemap.xml'],
    (p) =>
      p === 'guides/9'
        ? null
        : `<html lang="en"><head><title>Planning a garden | Plant Guides</title><link rel="canonical" href="${root + p}">${p === 'guides/5' ? '<meta name="robots" content="noindex">' : ''}</head><body><main><h1>Planning a garden</h1><p>Plant the seeds and give them water.</p></main></body></html>`,
  )
  const events = []
  await scanWebsite({ url: root, limit: 200 }, new AbortController().signal, (e) => events.push(e), {
    session,
    gap: 0,
  })
  const pages = events.filter((e) => e.type === 'page').map((e) => e.row)
  assert.equal(events.at(-1).type, 'done')
  assert.equal(pages.length, 200)
  assert.equal(calls.length, 205)
  assert.equal(new Set(calls).size, 205)
  assert.equal(calls.includes('banner.png'), false)
  assert.equal(events.find((e) => e.type === 'plan').summary.duplicates, 1)
  const blocked = pages.find((p) => p.url === root + 'guides/5')
  assert.ok(blocked.score <= 35)
  assert.deepEqual(blocked.blockers, ['indexability'])
  assert.equal(blocked.inspection.status, 'unknown')
  assert.equal(pages.filter((p) => p.http === 404).length, 1)
  const grouped = crossPages(pages)
  assert.equal(grouped.duplicates.find((g) => g.label === 'Title').members.length, 199)
  assert.ok(grouped.keywords.some((group) => group.html.length === 199))
  assert.equal(Papa.parse(siteCSV(grouped.rows, 'test')).data.length, 201)
})

test('limits, namespaces, fragments, XML ampersands and off-site/secret locations', async () => {
  const xml = list('a', 'a#navigation', 'c?x=1&amp;y=2', 'd', 'p?token=demo').replace(
    '</urlset>',
    '<url><loc>https://outside.example.org/</loc></url></urlset>',
  )
  const { session, policy } = fixture({ 'sitemap.xml': xml }, ['https://outside.example.org/a.xml'])
  const result = await discoverMaps({
    start: new URL(root),
    session,
    policy,
    limit: 2,
    signal: new AbortController().signal,
    emit: () => {},
  })
  assert.deepEqual(
    result.pages.map((p) => p.url),
    [root + 'a', root + 'c?x=1&y=2'],
  )
  assert.equal(result.summary.ignored, 3)
  assert.equal(result.summary.omitted, 1)
  assert.equal(result.summary.duplicates, 1)
  assert.equal(
    parseMap('<s:urlset><s:url><s:loc>https://example.org</s:loc></s:url></s:urlset>').items[0].loc,
    'https://example.org',
  )
  for (const text of ['<html/>', '<urlset>', '<!DOCTYPE urlset><urlset></urlset>'])
    assert.throws(() => parseMap(text))
})
test('stops job on origin backpressure or human verification, honors abort', async () => {
  for (const blocked of [429, 503, 'challenge']) {
    const { session } = fixture({ 'sitemap.xml': list('1', '2', '3') })
    const get = session.get
    session.get = async (url, opts) => {
      if (url.endsWith('.xml')) return get(url, opts)
      if (blocked === 'challenge') throw new ChallengeError('Stop')
      return { status: blocked }
    }
    await assert.rejects(
      scanWebsite({ url: root }, new AbortController().signal, () => {}, { session, gap: 0 }),
      ChallengeError,
    )
  }
  const signal = AbortSignal.abort()
  const { session, calls } = fixture({})
  await assert.rejects(
    scanWebsite({ url: root }, signal, () => {}, { session, gap: 0 }),
    { name: 'AbortError' },
  )
  assert.equal(calls.length, 0)
})
test('URL Inspection only when confirmed and scoped; stop on quota; do not infer Google indexing', async () => {
  const env = {
    ENABLE_GSC_REPORTS: 'true',
    GSC_PROPERTY: 'sc-domain:example.org',
    GSC_ACCESS_TOKEN: 'synthetic',
  }
  const signal = new AbortController().signal
  let calls = 0
  const fake = async (_, init) => {
    calls++
    assert.equal(JSON.parse(init.body).inspectionUrl, root)
    return calls === 2
      ? new Response('', { status: 429 })
      : Response.json({
          inspectionResult: { indexStatusResult: { verdict: 'PASS', coverageState: 'Indexed' } },
        })
  }
  const inspect = inspectionService(true, signal, env, fake)
  assert.equal((await inspectionService(false, signal, env, fake)(root)).status, 'unknown')
  assert.equal((await inspect('https://different.example/')).status, 'unknown')
  assert.equal((await inspect(root)).status, 'indexed')
  assert.equal((await inspect(root)).status, 'unknown')
  await inspect(root)
  assert.equal(calls, 2)
  assert.equal(indexVerdict({ verdict: 'PARTIAL' }).status, 'unknown')
  assert.equal(indexVerdict({ verdict: 'NEUTRAL' }).status, 'excluded')
})
test('GSC data joins by URL and groups topic evidence without inferring clicks or indexation', () => {
  const row = {
    url: root + 'a',
    title: 'Seed guide',
    primary: 'garden seed',
    topics: ['garden seed'],
    inspection: { status: 'unknown' },
  }
  const traffic = groupTraffic([
    { page: row.url + '?utm_source=test', query: 'Plant', clicks: 5, impressions: 100, position: 4 },
    { page: row.url, query: 'plant', clicks: 1, impressions: 50, position: 10 },
    { page: root + 'b', query: 'plant', clicks: 0, impressions: 80, position: 17 },
  ])
  const data = crossPages([row, { ...row, url: root + 'b' }, { url: root + 'c', title: '=SUM(1)' }], traffic)
  assert.equal(data.rows[0].search.position, 6)
  assert.equal(data.rows[0].search.ctr, 0.04)
  assert.equal(data.rows[2].search, undefined)
  assert.equal(data.rows[0].inspection.status, 'unknown')
  assert.equal(data.keywords.find((k) => k.term === 'plant').owners.length, 2)
  assert.equal(data.keywords.find((k) => k.term === 'garden seed').assessment, 'Trùng chủ đề')
  assert.equal(Papa.parse(topicCSV(data.keywords, 'test')).data.length, 5)
  assert.match(siteCSV(data.rows, 'test'), /'=SUM/)
})
