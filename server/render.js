import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { MB } from './network.js'

// The browser is offline. Only the original response and a bounded set of public,
// same-origin, read-only assets may be replayed. No browser cookies are forwarded.
function reply(resource) {
  const headers = {}
  for (const key of [
    'content-type',
    'content-security-policy',
    'x-content-type-options',
    'referrer-policy',
  ]) {
    if (resource.headers[key]) headers[key] = resource.headers[key]
  }
  return { status: resource.status, headers, body: resource.buffer }
}

function resourceLoader(session, origin) {
  const cache = new Map()
  let budget = 12 * MB
  let blocked = 0
  return {
    count: () => blocked,
    async serve(route) {
      const request = route.request()
      const url = new URL(request.url())
      if (
        url.origin !== origin ||
        request.method() !== 'GET' ||
        !['stylesheet', 'script', 'xhr', 'fetch'].includes(request.resourceType())
      ) {
        if (['stylesheet', 'script', 'xhr', 'fetch'].includes(request.resourceType())) blocked++
        return route.abort()
      }
      if (!cache.has(url.href)) {
        if (cache.size >= 24 || budget <= 0) {
          blocked++
          return route.abort()
        }
        cache.set(
          url.href,
          session
            .get(url, { limit: MB, originOnly: origin, assets: true, timeout: 4500 })
            .then((asset) => {
              budget -= asset.bytes
              if (budget < 0 || asset.truncated || asset.status !== 200) return null
              return asset
            })
            .catch(() => null),
        )
      }
      const asset = await cache.get(url.href)
      if (asset) return route.fulfill(reply(asset))
      blocked++
      return route.abort()
    },
  }
}

async function snapshot(browser, source, loader, mode) {
  if (!source || source.status !== 200 || source.truncated) return null
  const mobile = mode === 'mobile'
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
    locale: 'en-US',
    offline: true,
    acceptDownloads: false,
    permissions: [],
    javaScriptEnabled: true,
  })
  try {
    await context.routeWebSocket('**/*', (socket) => socket.close())
    if (mode === 'gpc')
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'globalPrivacyControl', { get: () => true })
      })
    const page = await context.newPage()
    let first = true,
      jsErrors = 0
    context.on('page', (popup) => {
      if (popup !== page) popup.close().catch(() => {})
    })
    await context.route('**/*', async (route) => {
      try {
        const req = route.request()
        if (first && req.isNavigationRequest() && req.url() === source.url) {
          first = false
          return await route.fulfill(reply(source))
        }
        if (req.isNavigationRequest()) return await route.abort()
        await loader.serve(route)
      } catch {
        await route.abort().catch(() => {})
      }
    })
    page.on('pageerror', () => {
      jsErrors++
    })
    page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}))
    await page.goto(source.url, { waitUntil: 'domcontentloaded', timeout: 9000 })
    await page.waitForTimeout(700)
    const data = await page.evaluate(() => {
      const canvas = document.createElement('canvas').getContext('2d')
      const width = (text, px) => {
        canvas.font = `${px}px Arial, sans-serif`
        return Math.round(canvas.measureText(text).width)
      }
      const html = document.documentElement.outerHTML
      if (html.length > 3 * 1024 * 1024) return null
      return {
        html,
        titlePx: width(document.title, 20),
        descriptionPx: width(document.querySelector('meta[name="description" i]')?.content || '', 14),
        cmp: {
          gpp: typeof window.__gpp === 'function',
          tcf: typeof window.__tcfapi === 'function',
          consent: ['ad_storage', 'ad_user_data', 'ad_personalization', 'analytics_storage'].every((name) =>
            html.includes(name),
          ),
        },
      }
    })
    if (!data || Buffer.byteLength(data.html) > 3 * MB) return null
    data.jsErrors = jsErrors
    if (mode !== 'gpc') {
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
        .catch(() => null)
      if (axe)
        data.axe = axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          count: v.nodes.length,
          example: v.nodes[0]?.target?.join(' ').slice(0, 160) || '',
          helpUrl: v.helpUrl,
        }))
    }
    return data
  } finally {
    await context.close().catch(() => {})
  }
}

export async function renderViews(raw, session, signal) {
  if (raw.status !== 200 || raw.truncated || process.env.RENDER_DOM === 'off') return {}
  const loader = resourceLoader(session, new URL(raw.url).origin)
  const browser = await chromium.launch({ headless: true, timeout: 7000, chromiumSandbox: true })
  const close = () => browser.close().catch(() => {})
  signal.addEventListener('abort', close, { once: true })
  const timer = setTimeout(close, 15000)
  try {
    const variant = async (flags) => {
      const source = await session.get(raw.url, {
        ...flags,
        timeout: 6500,
        originOnly: new URL(raw.url).origin,
      })
      if (source.url !== raw.url || !/html/i.test(source.type)) return null
      return source
    }
    const [desktop, mobile, gpc] = await Promise.all([
      snapshot(browser, raw, loader, 'desktop').catch(() => null),
      variant({ mobile: true })
        .then((res) => snapshot(browser, res, loader, 'mobile'))
        .catch(() => null),
      variant({ gpc: true })
        .then((res) => snapshot(browser, res, loader, 'gpc'))
        .catch(() => null),
    ])
    return { desktop, mobile, gpc, blocked: loader.count() }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', close)
    await close()
  }
}
