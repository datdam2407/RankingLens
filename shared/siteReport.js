import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { signals } from './signals.js'

export function parseMap(text) {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text) || XMLValidator.validate(text) !== true)
    throw new Error('XML không hợp lệ hoặc có DTD.')
  let xml
  try {
    xml = new XMLParser({
      removeNSPrefix: true,
      parseTagValue: false,
      trimValues: true,
      maxNestedTags: 32,
    }).parse(text)
  } catch {
    throw new Error('Không thể đọc cấu trúc XML.')
  }
  const index = Object.hasOwn(xml, 'sitemapindex')
  if (!index && !Object.hasOwn(xml, 'urlset')) throw new Error('Không phải sitemap XML.')
  const entries = index ? xml.sitemapindex?.sitemap : xml.urlset?.url
  const items = entries ? [entries].flat() : []
  if (items.length > 50000) throw new Error('Sitemap vượt 50.000 mục.')
  return { index, items }
}
export function indexVerdict(result) {
  const verdict = result?.verdict
  const status =
    verdict === 'PASS' ? 'indexed' : verdict === 'NEUTRAL' || verdict === 'FAIL' ? 'excluded' : 'unknown'
  return {
    status,
    verdict,
    coverage: result?.coverageState,
    googleCanonical: result?.googleCanonical,
    lastCrawl: result?.lastCrawlTime,
  }
}
const important = [
  'http-status',
  'indexability',
  'robots-google',
  'canonical',
  'html-size',
  'title',
  'h1',
  'description',
  'content-depth',
  'image-alt',
  'links',
  'json-ld',
  'viewport',
  'open-graph',
]
export function summarizeReport({ checks, score, meta, text, gates }, url, redirected = false) {
  const main = signals({ url, ...meta, text })
  const topics = main.candidates
    .filter((c) => [...c.locations].some((l) => ['h1', 'title', 'heading', 'recurring'].includes(l)))
    .slice(0, 5)
    .map((c) => c.term)
  const flags = checks.filter((c) => c.status === 'fail').map((c) => c.id)
  const warnings = checks.filter((c) => c.status === 'warn')
  const sorted = [...checks.filter((c) => c.status === 'fail'), ...warnings].sort((a, b) => {
    const priority = (c) =>
      (c.status === 'fail' ? 0 : 100) + (important.includes(c.id) ? important.indexOf(c.id) : 50)
    return priority(a) - priority(b)
  })
  const blockers = ['indexability', 'robots-google', 'canonical'].filter((id) => flags.includes(id))
  if (redirected) blockers.unshift('redirect')
  return {
    score,
    gates,
    blockers,
    measured: checks.filter((c) => c.status !== 'unknown').length,
    title: meta.title,
    description: meta.description,
    h1: meta.h1[0] || '',
    words: meta.words,
    canonical: meta.canonical,
    topics,
    primary: topics[0] || '',
    failures: flags.length,
    warnings: warnings.length,
    issues: sorted.slice(0, 7).map(({ title, fix, status }) => ({ title, fix, status })),
    strengths: checks
      .filter((c) => important.includes(c.id) && c.status === 'pass')
      .map((c) => c.title)
      .slice(0, 7),
  }
}
