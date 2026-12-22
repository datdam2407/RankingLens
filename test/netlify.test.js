import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import handler, { config } from '../netlify/functions/ranklens.mjs'
import { handleNetlify } from '../server/netlifyHandler.js'
import { runBatches, batchSize } from '../shared/sitemapBatches.js'
import { apiFetch, setAccess } from '../src/api.js'

// No sockets, live hostnames, credentials or customer reports. All public web
// traffic is replaced at the session boundary, not at the analysis function.
const base = 'https://ranklens.example'
const origin = 'https://www.example.org'
function req(path, body, headers = {}) {
  return new Request(base + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { origin: base, 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  })
}
function fixture() {
  const calls = []
  const session = {
    policy: async () => ({
      response: { url: origin + '/robots.txt', status: 200, text: 'User-agent: *\nAllow: /' },
      rules: { getSitemaps: () => [origin + '/sitemap.xml'] },
    }),
    get: async (input, options) => {
      const url = String(input)
      if (options?.originOnly) assert.equal(new URL(url).origin, options.originOnly)
      calls.push(url)
      const path = new URL(url).pathname
      const maps = path === '/sitemap.xml'
      const child = path.match(/^\/sub-(\d)\.xml$/)
      let text = `<html lang="en"><head><title>Outdoor garden | Garden</title><link rel="canonical" href="${url}"></head><body><h1>Outdoor garden</h1><p>Tips for preparing a garden.</p><script>not part of report</script></body></html>`
      if (maps)
        text = `<sitemapindex>${[0, 1, 2, 3].map((n) => `<sitemap><loc>${origin}/sub-${n}.xml</loc></sitemap>`).join('')}</sitemapindex>`
      if (child)
        text = `<urlset>${Array.from({ length: 50 }, (_, i) => `<url><loc>${origin}/garden/${Number(child[1]) * 50 + i}</loc></url>`).join('')}</urlset>`
      const missing = path === '/not-found' || path.endsWith('.txt')
      return {
        url,
        status: missing ? 404 : 200,
        headers: {},
        buffer: Buffer.from(text),
        text,
        type: maps || child ? 'application/xml' : 'text/html',
        redirects: [],
        ttfb: 115,
        bytes: text.length,
        protocol: 'HTTP/2',
      }
    },
  }
  return { calls, options: { sessionFactory: () => session, gap: 0 } }
}
function env(t, overrides = {}) {
  for (const [key, value] of Object.entries({
    RANKLENS_PASSWORD: '',
    GSC_ACCESS_TOKEN: '',
    GSC_PROPERTY: '',
    ENABLE_GSC_REPORTS: '',
    ...overrides,
  })) {
    const old = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (old === undefined) delete process.env[key]
      else process.env[key] = old
    })
  }
}
test('Netlify v2 publishes required API paths and a health check independent of API keys', async (t) => {
  env(t)
  const toml = readFileSync('netlify.toml', 'utf8')
  assert.match(toml, /functions = "netlify\/functions"/)
  assert.match(toml, /publish = "dist"/)
  assert.deepEqual(config.path.sort(), [
    '/api/audit',
    '/api/health',
    '/api/search-analytics',
    '/api/site-scan',
  ])
  const res = await handler(req('health'))
  assert.equal(res.status, 200)
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.equal((await res.json()).runtime, 'netlify')
  for (const path of ['audit', 'site-scan', 'search-analytics']) {
    const bad = await handler(req(path, {}))
    assert.equal(bad.status, 422)
    assert.match(bad.headers.get('content-type'), /application\/json/)
  }
})
test('free Netlify auditing and comparison return real analysis; upstream 404 is not a missing API', async (t) => {
  env(t)
  const { options } = fixture()
  for (const comparison of [true, false]) {
    const res = await handleNetlify(req('audit', { url: origin, comparison }), {}, options)
    assert.equal(res.status, 200)
    const report = await res.json()
    assert.equal(report.transport.status, 200)
    assert.deepEqual(report.meta.h1, ['Outdoor garden'])
    assert.ok(report.groups.length > 0)
    assert.equal(report.pillars.length, 8)
    assert.equal(report.samples.desktop, null)
    assert.equal(report.resources.sitemap.status, 200)
    assert.ok(!JSON.stringify(report).includes('not part of report'))
  }
  const res = await handleNetlify(req('audit', { url: origin + '/not-found' }), {}, options)
  assert.equal(res.status, 200)
  assert.equal((await res.json()).transport.status, 404)
})
test('stateless sitemap split handles 200 pages with 4 child maps; no repeat scans, no private Google calls', async (t) => {
  env(t)
  const { options, calls } = fixture()
  const events = [],
    batches = []
  async function send(body) {
    if (body.phase === 'pages') batches.push(body.urls.length)
    const res = await handleNetlify(req('site-scan', body), {}, options)
    assert.equal(res.status, 200)
    return res.json()
  }
  const plan = await send({ url: origin, limit: 200, inspect: false })
  await runBatches({ plan, send, signal: AbortSignal.timeout(12000), emit: (e) => events.push(e) })
  assert.equal(batches.length, Math.ceil(200 / batchSize))
  assert.ok(batches.every((n) => n <= batchSize))
  assert.equal(events.filter((e) => e.type === 'map').length, 5)
  assert.equal(events.at(-1).completed, 200)
  assert.equal(events.at(-1).limited, false)
  assert.equal(new Set(calls).size, 205)
  assert.equal(calls.length, 205)
  assert.ok(
    events
      .filter((e) => e.type === 'page')
      .every((e) => e.row.inspection.status === 'unknown' && e.row.score != null),
  )
})
test('individual batches reject off-origin URLs, private hosts, sensitive data and unsupported API methods', async (t) => {
  env(t)
  const { options, calls } = fixture()
  for (const body of [
    { phase: 'pages', urls: ['https://example.com/'] },
    { phase: 'pages', urls: [origin + '/?token=fake'] },
    { phase: 'map', map: 'http://localhost/sitemap.xml' },
    { phase: 'pages', urls: [] },
    { phase: 'pages', urls: Array(10).fill(origin) },
    { inspect: true },
  ]) {
    const res = await handleNetlify(req('site-scan', { url: origin, ...body }), {}, options)
    assert.equal(res.status, 422)
  }
  assert.equal(calls.length, 0)
  assert.equal((await handler(req('audit', { url: origin, html: 'private' }))).status, 400)
  assert.equal(
    (await handler(req('audit', { url: origin }, { origin: 'https://different.example' }))).status,
    403,
  )
  assert.equal((await handler(req('audit'))).status, 405)
})
test('personal password protects scans; GSC is never accessible on an unprotected deployment', async (t) => {
  env(t, { GSC_ACCESS_TOKEN: 'nonlive', GSC_PROPERTY: 'sc-domain:example.org', ENABLE_GSC_REPORTS: 'true' })
  const { options } = fixture()
  const read = await handler(req('search-analytics', { confirm: true }))
  assert.equal(read.status, 422)
  process.env.RANKLENS_PASSWORD = 'synthetic-only'
  assert.equal((await handler(req('audit', { url: origin }))).status, 401)
  const authorized = await handleNetlify(
    req('audit', { url: origin, comparison: true }, { 'x-ranklens-access': 'synthetic-only' }),
    {},
    options,
  )
  assert.equal(authorized.status, 200)
  assert.doesNotMatch(await authorized.text(), /nonlive|synthetic-only/)
})
test('frontend explains missing Netlify Functions and does not transmit a password off origin', async (t) => {
  setAccess('synthetic-only')
  t.after(() => setAccess(''))
  const calls = t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/api/audit')
    assert.equal(init.redirect, 'error')
    assert.equal(init.mode, 'same-origin')
    return new Response('<html>Not found</html>', { status: 404, headers: { 'Content-Type': 'text/html' } })
  })
  const response = await apiFetch('/api/audit', { method: 'POST' })
  assert.match((await response.json()).error, /Netlify Functions/)
  await assert.rejects(apiFetch('https://other.example/api/audit'))
  assert.equal(calls.mock.callCount(), 1)
})
