import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync, deflateSync, brotliCompressSync, zstdCompressSync } from 'node:zlib'
import { Readable } from 'node:stream'
import { audit } from '../server/audit.js'
import { publicUrl, isPublicIP, readBounded, AuditError, challenge } from '../server/network.js'
import { owns, crux } from '../server/metrics.js'
import { example } from '../src/example.js'

const url = 'https://example.com/us/solar-calculator/'
test('URL validation normalizes web URLs and rejects local, file and credential URLs', () => {
  assert.equal(publicUrl('example.com/us/solar-calculator/#today').href, url)
  for (const value of [
    '',
    'ftp://example.com',
    'file:///tmp/page.html',
    'https://127.0.0.1',
    'https://[::1]/',
    'http://site.local',
    'localhost',
    'https://example.com:8123',
    'https://a:b@example.com',
  ]) {
    assert.throws(() => publicUrl(value), AuditError)
  }
  for (const ip of [
    '172.16.1.1',
    '10.11.0.1',
    '169.254.1.1',
    '::1',
    '::ffff:192.168.1.1',
    'fc00::1',
    '0.0.0.0',
  ])
    assert.equal(isPublicIP(ip), false)
  assert.equal(isPublicIP('8.8.8.8'), true)
  assert.equal(isPublicIP('2606:4700:4700::1111'), true)
})
test('Compressed responses are limited on decoded bytes, never compressed length', async () => {
  const text = Buffer.from('Solar panel calculator. '.repeat(300))
  for (const [encoding, zip] of [
    ['gzip', gzipSync],
    ['br', brotliCompressSync],
    ['deflate', deflateSync],
    ['zstd', zstdCompressSync],
  ]) {
    const short = await readBounded(Readable.from([zip(text)]), encoding, 256)
    assert.equal(short.truncated, true)
    assert.deepEqual(short.buffer, text.subarray(0, 256))
    const whole = await readBounded(Readable.from([zip(text)]), encoding, text.length)
    assert.equal(whole.truncated, false)
    assert.deepEqual(whole.buffer, text)
  }
})
test('A verification page must not be graded as the requested site', () => {
  assert.equal(challenge({ headers: {}, buffer: Buffer.from('<title>Just a moment...</title>') }), true)
})
test('File input exercises the analysis worker without network, noindex caps total, no HTML or private request fields in report', async () => {
  const result = await audit(
    {
      url,
      html: `<html lang="en"><head><title>Solar panel calculator</title><meta name="robots" content="noindex"><link rel="canonical" href="${url}"></head><body><main><h1>Solar panel calculator</h1><p>Use this solar panel calculator to find the estimated cost.</p></main><script>window.sample = 'private-example'</script></body></html>`,
    },
    AbortSignal.timeout(7000),
  )
  assert.ok(result.score <= 35)
  assert.equal(result.source, 'html')
  assert.equal(result.pillars.length, 8)
  assert.ok(result.groups.length)
  assert.equal(result.checks.find((c) => c.id === 'http-status').status, 'unknown')
  assert.ok(!JSON.stringify(result).includes('private-example'))
})
test('Google data can only be attached to the configured property', () => {
  assert.equal(owns('sc-domain:example.com', url), true)
  assert.equal(owns('sc-domain:example.com', 'https://notexample.com'), false)
  assert.equal(owns('https://example.com/us/', url), true)
  assert.equal(owns('https://example.com/uk/', url), false)
})
test('CrUX 404 falls back to origin, leaves missing metrics unknown', async (t) => {
  const levels = []
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const body = JSON.parse(options.body)
    levels.push(body.url || body.origin)
    if (body.url) return new Response(null, { status: 404 })
    return Response.json({
      record: { metrics: { cumulative_layout_shift: { percentiles: { p75: '0.08' } } } },
    })
  })
  const result = await crux(url, AbortSignal.timeout(2500))
  assert.deepEqual(levels, [url, 'https://example.com'])
  assert.equal(result.level, 'origin')
  assert.equal(result.cls, 0.08)
  assert.equal(result.inp, null)
})
test('Sample explicitly distinguishes observations, estimates and missing data', () => {
  assert.equal(example.source, 'example')
  assert.ok(example.checks.some((c) => c.status === 'unknown'))
  assert.equal(example.meta.missingAlt, 7)
  assert.equal(example.groups[0].primary, 'daily horoscope')
})
