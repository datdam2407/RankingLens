import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, scoreChecks } from '../server/analysis/index.js'

const url = 'https://example.test/guide'
const html = (body, head = '', lang = 'vi') =>
  `<!doctype html><html lang="${lang}"><head>${head}</head><body>${body}</body></html>`
const title = '<title>Hướng dẫn chi tiết để nấu bánh mì ngon ngay tại nhà</title>'
const head = `${title}<link rel="canonical" href="/guide"><meta name="viewport" content="width=device-width,initial-scale=1">`
const prose = 'Hướng dẫn nấu bánh ngon tại nhà. '.repeat(50)
const document = html(`<main><h1>Bánh mì</h1><p>${prose}</p></main>`, head)
const file = (text, status = 200) => ({ url, status, text, truncated: false, type: 'text/plain' })
const script = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`
function fixture({ source = document, raw = {}, ...opts } = {}) {
  return analyze({
    url,
    requestedUrl: url,
    raw: {
      status: 200,
      html: source,
      protocol: 'HTTP/2',
      ttfb: 315,
      redirects: [],
      headers: { 'content-encoding': 'br' },
      ...raw,
    },
    ...opts,
  })
}
function check(report, id) {
  const result = report.checks.find((c) => c.id === id)
  assert.ok(result, `Missing check: ${id}`)
  return result
}
const state = (report, id) => check(report, id).status

test('weight normalization excludes unknown observations and unmeasured pillars', () => {
  const checks = [
    { id: 'a', pillar: 0, status: 'pass' },
    { id: 'b', pillar: 0, status: 'warn' },
    { id: 'c', pillar: 1, status: 'unknown' },
    { id: 'd', pillar: 4, status: 'fail' },
  ]
  const report = scoreChecks(checks)
  assert.deepEqual(
    report.pillars.map((p) => p.weight),
    [20, 20, 18, 12, 10, 8, 7, 5],
  )
  assert.deepEqual(
    report.pillars.map((p) => p.score),
    [75, null, null, null, 0, null, null, null],
  )
  assert.equal(report.score, 50)
  assert.equal(scoreChecks([]).score, null)
  assert.equal(scoreChecks(checks, { servingCritical: true }).pillars[0].score, 40)
  assert.equal(scoreChecks(checks, { canonicalMismatch: true }).score, 35)
  assert.equal(scoreChecks(checks, { robotsBlocked: true, unsafe: true }).score, 0)
})

test('unique checks, bounded text and real HTML extraction without counting boilerplate', () => {
  const body = `<nav>trình đơn</nav><main><h1>Xin chào</h1><h3>Tin tức</h3><p>Bánh <em>mì</em>.</p>
    <span hidden>ẩn</span><script>hidden()</script><img src="x"><img alt="" src="bg.webp">
    <a href="/other">Đọc</a><a href="https://news.example.test/">Bài</a><a href="https://else.test/">Nguồn</a></main>
    <footer><h2>Dịch vụ</h2></footer>`
  const report = fixture({ source: html(body, head) })
  assert.equal(report.text, 'Xin chào Tin tức Bánh mì. Đọc Bài Nguồn')
  assert.equal(report.meta.title, 'Hướng dẫn chi tiết để nấu bánh mì ngon ngay tại nhà')
  assert.equal(report.meta.canonical, url)
  assert.deepEqual(report.meta.h1, ['Xin chào'])
  assert.equal(report.meta.rawWords, report.meta.words)
  assert.equal(report.meta.renderedWords, null)
  assert.equal(report.meta.internal, 2)
  assert.equal(report.meta.external, 1)
  assert.equal(report.meta.images, 2)
  assert.equal(report.meta.missingAlt, 1)
  assert.equal(state(report, 'heading-order'), 'warn')
  assert.equal(state(report, 'readability'), 'unknown')
  assert.equal(new Set(report.checks.map((c) => c.id)).size, report.checks.length)
  assert.equal(new Set(report.checks.map((c) => c.pillar)).size, 8)
  for (const c of report.checks) {
    assert.ok(['auto', 'review', 'manual'].includes(c.method))
    assert.ok(['pass', 'warn', 'fail', 'unknown'].includes(c.status))
    assert.ok(c.title && c.evidence && (c.fix || c.status === 'pass'), c.id)
  }
  assert.equal(fixture({ source: html(`<main>${'abcd '.repeat(30_000)}</main>`) }).text.length, 120_000)
})

test('HTTP/size caps apply only to serving; missing transport data is not failure', () => {
  for (const raw of [{ status: 503 }, { bytes: 2_097_153 }, { truncated: true }]) {
    const report = fixture({ raw })
    assert.ok(report.pillars[0].score <= 40)
    assert.match(report.gates.join(' '), /40/)
  }
  const edge = fixture({ raw: { bytes: 2_097_152 } })
  assert.equal(state(edge, 'html-size'), 'warn')
  assert.equal(edge.gates.length, 0)
  const offline = analyze({ url, raw: { html: document, status: null } })
  for (const id of [
    'http-status',
    'https',
    'redirects',
    'protocol',
    'tls',
    'compression',
    'ttfb',
    'gsc',
    'web-risk',
    'axe',
    'robots-google',
    'raw-coverage',
  ]) {
    assert.equal(state(offline, id), 'unknown', id)
  }
  assert.deepEqual(offline.gates, [])
})

test('Googlebot rules honor path specificity; HTML instead of robots is inconclusive', () => {
  const source = `User-agent: *\nDisallow: /\nUser-agent: Googlebot\nDisallow: /gu\nAllow: /guide$`
  const report = fixture({ files: { robots: file(source) } })
  assert.equal(state(report, 'robots-google'), 'pass')
  assert.equal(state(report, 'robots-ai'), 'warn')
  const denied = fixture({ files: { robots: file('User-agent: *\nDisallow: /guide') } })
  assert.equal(denied.score, 35)
  assert.match(check(denied, 'robots-google').evidence, /Dòng 2/)
  assert.equal(state(fixture({ files: { robots: file(document) } }), 'robots-google'), 'unknown')
  assert.equal(state(fixture({ files: { robots: file('', 404) } }), 'robots-google'), 'pass')
})

test('blockers use header scope, raw and rendered directives; missing canonical is not a blocker', () => {
  const otherBot = fixture({ raw: { headers: { 'x-robots-tag': 'bingbot: noindex' } } })
  assert.equal(state(otherBot, 'indexability'), 'pass')
  const blocked = fixture({ raw: { headers: { 'x-robots-tag': 'googlebot: noindex, max-snippet:0' } } })
  assert.equal(blocked.score, 35)
  assert.equal(state(blocked, 'snippet'), 'warn')
  assert.equal(
    state(
      fixture({ source: html('text', '<meta NAME="ROBOTS" CONTENT="none">'), desktop: { html: document } }),
      'indexability',
    ),
    'fail',
  )
  const alternate = fixture({ mobile: { html: html('Text', '<link rel="canonical" href="/guide/">') } })
  assert.equal(alternate.score, 35)
  assert.equal(state(alternate, 'canonical'), 'fail')
  const missing = fixture({ source: html('Text') })
  assert.equal(state(missing, 'canonical'), 'warn')
  assert.equal(missing.gates.length, 0)
  assert.equal(
    fixture({ metrics: { risk: { unsafe: true } }, files: { robots: file('User-agent: *\nDisallow: /') } })
      .score,
    0,
  )
})

test('validates XML structures, loc and lastmod; never expands DTD or grades partial XML', () => {
  const xml = (text) => fixture({ files: { sitemap: file(text) } })
  const good = xml(
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url}</loc><lastmod>2024-01-31</lastmod></url></urlset>`,
  )
  assert.equal(state(good, 'sitemap'), 'pass')
  assert.equal(state(good, 'sitemap-lastmod'), 'pass')
  const bad = xml(
    '<sitemapindex><sitemap><loc>/relative</loc><lastmod>2024-02-31</lastmod></sitemap></sitemapindex>',
  )
  assert.equal(state(bad, 'sitemap'), 'fail')
  assert.equal(state(bad, 'sitemap-lastmod'), 'warn')
  assert.equal(state(xml('<!DOCTYPE urlset><urlset></urlset>'), 'sitemap'), 'fail')
  assert.equal(
    state(fixture({ files: { sitemap: { ...file('<urlset>'), truncated: true } } }), 'sitemap'),
    'unknown',
  )
})

test('CrUX URL or origin takes precedence; lab TBT never substitutes for INP', () => {
  const psi = { performance: 95, tbt: 125, lcp: 1900, cls: 0.05 }
  const lab = fixture({ metrics: { psi } })
  assert.equal(state(lab, 'lcp'), 'pass')
  assert.equal(state(lab, 'inp'), 'unknown')
  assert.match(check(lab, 'lcp').evidence, /PSI/)
  const field = fixture({ metrics: { psi, crux: { level: 'origin', lcp: 4400, cls: 0, inp: 250 } } })
  assert.equal(state(field, 'lcp'), 'fail')
  assert.equal(state(field, 'inp'), 'warn')
  assert.equal(state(field, 'cls'), 'pass')
  assert.match(check(field, 'lcp').evidence, /toàn tên miền/)
})

test('reports JS-only JSON-LD, partial DOM coverage, mobile gaps and invalid raw schema', () => {
  const ld = script({
    '@context': 'https://schema.org',
    '@graph': [{ '@type': 'Article', '@id': '#post', headline: 'Bánh mì' }],
  })
  const rendered = html(`<main><h1>Bánh mì</h1><p>${prose}</p></main>`, head + ld)
  const report = fixture({
    source: html('<main></main>', head),
    desktop: { html: rendered, titlePx: 605 },
    mobile: { html: html('<main>Rỗng</main>') },
  })
  assert.equal(report.meta.rawWords, 0)
  assert.ok(report.meta.renderedWords > 300)
  assert.deepEqual(report.meta.schema, ['Article'])
  assert.equal(state(report, 'schema-ssr'), 'fail')
  assert.equal(state(report, 'schema-graph'), 'pass')
  assert.equal(state(report, 'schema-match'), 'pass')
  assert.equal(state(report, 'raw-coverage'), 'fail')
  assert.equal(state(report, 'mobile-parity'), 'fail')
  assert.match(check(report, 'title').evidence, /605 px/)
  const bad = fixture({ source: html('A', '<script type="application/ld+json">{,}</script>') })
  assert.equal(state(bad, 'json-ld'), 'fail')
})

test('detects short content, skips tool word counts and scopes readability to English', () => {
  assert.equal(state(fixture({ source: html('Hello') }), 'h1'), 'fail')
  assert.equal(state(fixture({ source: html('Hello') }), 'content-depth'), 'fail')
  assert.equal(
    state(
      fixture({ source: html('<main><h1>BMI calculator</h1><input type="number"></main>') }),
      'content-depth',
    ),
    'unknown',
  )
  const english = fixture({
    source: html(
      '<article>' + 'This guide covers how to make bread at home. '.repeat(25) + '</article>',
      '',
      'en-US',
    ),
  })
  assert.match(check(english, 'readability').evidence, /FRE/)
})

test('flags future dates and placeholder text; optional missing llms.txt is not penalized', () => {
  const source = html(
    '<article><time datetime="2099-01-01">Ngày đăng</time>As an AI language model</article>',
  )
  const report = fixture({ source, files: { llms: file(document) } })
  assert.equal(state(report, 'dates'), 'fail')
  assert.equal(state(report, 'editorial-residue'), 'fail')
  assert.equal(state(report, 'llms'), 'fail')
  const absent = fixture({ files: { llms: file(document, 404) } })
  assert.equal(state(absent, 'llms'), 'unknown')
  assert.equal(absent.score, fixture().score)
})

test('reports tracking risk and actual axe findings, without certifying GPC or legal compliance', () => {
  const source = html('<main>Page</main><script src="https://pagead2.googlesyndication.com/ads.js"></script>')
  const desktop = { html: source, axe: [{ id: 'label', impact: 'critical', count: 2, example: '#q' }] }
  const report = fixture({ source, desktop, gpc: { html: source } })
  for (const id of ['privacy', 'opt-out', 'axe']) assert.equal(state(report, id), 'fail')
  assert.equal(state(report, 'gpc'), 'warn')
  assert.equal(state(report, 'can-spam'), 'unknown')
  assert.equal(state(fixture({ desktop: { html: document, axe: [] } }), 'axe'), 'pass')
})

test('retention uses token overlap, including 60% and 90% boundaries', () => {
  const page = (text) => html(`<main>${text}</main>`)
  const desktop = { html: page('one two three four five six seven eight nine ten') }
  const cases = [
    ['a b c d e f g h i j', 'fail'],
    ['one two three four five', 'fail'],
    ['one two three four five six', 'warn'],
    ['one two three four five six seven eight nine', 'pass'],
  ]
  for (const [text, expected] of cases) {
    const source = page(text)
    const report = fixture({ source, desktop, mobile: { html: source } })
    assert.equal(state(report, 'raw-coverage'), expected)
    assert.equal(state(report, 'mobile-parity'), expected)
  }
})

test('error templates do not earn content points, and optional policy signals do not imply trust', () => {
  const error = fixture({ raw: { status: 404, headers: { 'x-robots-tag': 'noindex' } } })
  assert.equal(error.pillars[1].score, null)
  assert.equal(state(error, 'indexability'), 'fail')
  assert.ok(error.score <= 35)
  const policy = fixture({
    files: { security: file('Contact: mailto:contact@example.test\nExpires: 2099-05-01T00:00:00Z') },
  })
  assert.equal(state(policy, 'security-txt'), 'unknown')
  assert.equal(policy.score, fixture().score)
})

test('reports exact sources for CrUX TTFB, HTTP canonical, TLS and social metadata', () => {
  const yesterday = new Date(Date.now() - 86_400_000)
  const source = html(
    '<h1>Article</h1>',
    `<link rel="alternate" hreflang="vi" href="${url}">
    <meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/brand.svg">
    <meta property="og:url" content="${url}"><meta property="og:type" content="article"><meta property="og:title" content="Article">
    <meta property="og:image" content="https://example.test/card.png"><meta property="og:description" content="Summary">
    <meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
  )
  const report = fixture({
    source,
    raw: {
      headers: { link: `<${url}>; rel="canonical"` },
      tls: {
        version: 'TLSv1.3',
        validFrom: yesterday.toISOString(),
        validTo: new Date(+yesterday + 201 * 86_400_000).toISOString(),
      },
    },
    metrics: { crux: { level: 'url', ttfb: 1900 } },
  })
  for (const id of ['tls', 'hreflang', 'canonical', 'open-graph', 'twitter-card', 'favicon'])
    assert.equal(state(report, id), 'pass', id)
  assert.equal(state(report, 'certificate'), 'warn')
  assert.equal(state(report, 'ttfb'), 'fail')
  assert.match(check(report, 'ttfb').evidence, /CrUX p75 URL/)
})
