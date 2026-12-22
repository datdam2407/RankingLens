import { clip, httpUrl, readPage } from './page.js'
import { scoreChecks } from './score.js'
import { serving } from './serving.js'
import { content, isTool } from './content.js'
import { crawl } from './crawl.js'
import { trust, external } from './trust.js'
import { structured, aiSearch } from './discovery.js'
import { privacy } from './privacy.js'

export { scoreChecks }

function contextOf(payload) {
  const raw = { ...payload.raw, html: payload.raw?.html ?? '', headers: payload.raw?.headers ?? {} }
  const knownUrl = !!httpUrl(payload.url)
  const url = httpUrl(payload.url) ?? new URL('https://offline.invalid/')
  url.hash = ''
  const snapshot = (data, compact = true) =>
    typeof data?.html === 'string' ? readPage(data.html, url, compact) : null
  const desktopPage = snapshot(payload.desktop, false)
  const rawPage = snapshot(raw, !!desktopPage)
  const mobilePage = snapshot(payload.mobile)
  const gpcPage = snapshot(payload.gpc)
  const page = desktopPage ?? rawPage
  const snapshots = [rawPage, desktopPage, mobilePage].filter(Boolean)
  return {
    ...payload,
    raw,
    url,
    knownUrl,
    metrics: payload.metrics ?? {},
    files: payload.files ?? {},
    snapshots,
    rawPage,
    desktopPage,
    mobilePage,
    gpcPage,
    page,
    tool: isTool(page, url),
  }
}

/** Analyze supplied snapshots only. No network, browser or service calls here. */
export function analyze(payload) {
  const context = contextOf(payload)
  const { page, rawPage, desktopPage, raw } = context
  const errorPage = raw.status != null && raw.status !== 200
  const checks = []
  const forPillar =
    (pillar) =>
    (id, status, title, evidence, fix, method = 'auto') => {
      // An error response may be a branded template, not the requested content.
      // Preserve explicit blockers without giving points for this template.
      if (errorPage) {
        if (['viewport', 'mobile-parity', 'entity', 'hreflang', 'snippet'].includes(id)) return
        if (['indexability', 'canonical'].includes(id) && status !== 'fail') return
      }
      checks.push({
        id,
        pillar,
        status,
        title,
        evidence: clip(evidence, 420),
        fix: status === 'pass' ? '' : clip(fix, 360),
        method,
      })
    }
  serving(forPillar(0), context)
  const canonical = crawl(forPillar(2), forPillar(5), context)
  if (!errorPage) {
    content(forPillar(1), context)
    trust(forPillar(3), context)
    structured(forPillar(4), context)
    aiSearch(forPillar(5), context)
    privacy(forPillar(6), context)
  } else {
    for (const i of [1, 3, 4, 6]) {
      forPillar(i)(
        `unavailable-${i}`,
        'unknown',
        'Không chấm nội dung trang lỗi',
        `URL trả về HTTP ${raw.status} thay vì trang đích.`,
        'Kiểm tra lại khi URL trả về nội dung chính với HTTP 200.',
      )
    }
  }
  external(forPillar(7), context)
  checks.sort((a, b) => a.pillar - b.pillar)

  const meta = {
    title: clip(page.title, 600),
    description: clip(page.description, 1200),
    canonical: clip(canonical, 2048),
    h1: page.h1.slice(0, 50),
    headings: page.headings.slice(0, 200).map((h) => `H${h.level} · ${h.text}`),
    words: page.count,
    internal: page.internal,
    external: page.external,
    images: page.images.length,
    missingAlt: page.missingAlt,
    schema: page.schema.types.slice(0, 100),
    lang: clip(page.lang, 35),
    rawWords: rawPage.count,
    renderedWords: desktopPage?.count ?? null,
  }
  return { ...scoreChecks(checks), checks, meta, text: page.text.slice(0, 120_000) }
}
