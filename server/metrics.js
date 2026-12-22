// Optional, server-only data providers. A missing key, an error and a negative
// finding are three distinct states. Never manufacture field or search data.
const num = (value) => (value == null || value === '' || !Number.isFinite(+value) ? null : +value)
async function json(url, signal, data, headers = {}) {
  const response = await fetch(url, {
    method: data ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...headers },
    body: data ? JSON.stringify(data) : undefined,
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
  })
  if (!response.ok) throw Object.assign(new Error('provider error'), { status: response.status })
  return response.json()
}

export async function crux(url, signal) {
  const api =
    'https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=' +
    encodeURIComponent(process.env.CRUX_API_KEY)
  for (const level of ['url', 'origin']) {
    try {
      const { record } = await json(api, signal, {
        [level]: level === 'url' ? url : new URL(url).origin,
        formFactor: 'PHONE',
      })
      const p75 = (metric) => num(record.metrics[metric]?.percentiles?.p75)
      return {
        level,
        lcp: p75('largest_contentful_paint'),
        inp: p75('interaction_to_next_paint'),
        cls: p75('cumulative_layout_shift'),
        ttfb: p75('experimental_time_to_first_byte'),
        period: record.collectionPeriod,
      }
    } catch (err) {
      if (err.status !== 404) throw err
    }
  }
  return null
}
async function pageSpeed(url, signal) {
  const query = new URLSearchParams({ url, strategy: 'mobile', key: process.env.PSI_API_KEY })
  const { lighthouseResult: r } = await json(
    'https://www.googleapis.com/pagespeedonline/v5/runPagespeed?' + query,
    signal,
  )
  if (r.runtimeError || r.categories.performance.score == null) throw new Error('No lab result')
  const lab = (id) => num(r.audits[id]?.numericValue)
  return {
    performance: Math.round(r.categories.performance.score * 100),
    lcp: lab('largest-contentful-paint'),
    tbt: lab('total-blocking-time'),
    cls: lab('cumulative-layout-shift'),
  }
}
async function webRisk(url, signal) {
  const q = new URLSearchParams({ uri: url, key: process.env.WEB_RISK_API_KEY })
  for (const name of ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE']) q.append('threatTypes', name)
  const result = await json('https://webrisk.googleapis.com/v1/uris:search?' + q, signal)
  return { unsafe: Boolean(result.threat?.threatTypes?.length) }
}

// A private installation can supply its own short-lived, read-only OAuth token
// and one property. No token is accepted from, or sent to, the report client.
export function owns(property, url) {
  const page = new URL(url)
  if (property?.startsWith('sc-domain:')) {
    const domain = property.slice(10).toLowerCase()
    return page.hostname === domain || page.hostname.endsWith('.' + domain)
  }
  try {
    const prefix = new URL(property)
    return prefix.origin === page.origin && page.pathname.startsWith(prefix.pathname)
  } catch {
    return false
  }
}
async function inspectGoogle(url, signal) {
  const siteUrl = process.env.GSC_PROPERTY
  const auth = { Authorization: `Bearer ${process.env.GSC_ACCESS_TOKEN}` }
  const date = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
  const [inspection, search] = await Promise.all([
    json(
      'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
      signal,
      { inspectionUrl: url, siteUrl, languageCode: 'vi-VN' },
      auth,
    ).catch(() => null),
    json(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
      signal,
      {
        startDate: date(92),
        endDate: date(3),
        dimensions: ['query'],
        rowLimit: 250,
        type: 'web',
        dimensionFilterGroups: [
          {
            filters: [
              { dimension: 'page', operator: 'equals', expression: url },
              { dimension: 'country', operator: 'equals', expression: 'usa' },
            ],
          },
        ],
      },
      auth,
    ).catch(() => null),
  ])
  if (!inspection && !search) throw new Error('GSC unavailable')
  const index = inspection?.inspectionResult?.indexStatusResult
  return {
    gsc: index && {
      verdict: index.verdict,
      coverage: index.coverageState,
      googleCanonical: index.googleCanonical,
      lastCrawlTime: index.lastCrawlTime,
    },
    queries:
      search?.rows?.map(({ keys, clicks, impressions, position, ctr }) => ({
        query: keys[0],
        clicks,
        impressions,
        position,
        ctr,
        volume: null,
        cannibalization: null,
      })) || [],
  }
}

export async function metricsFor(url, signal) {
  const metrics = {},
    states = {},
    queries = []
  const providers = [
    ['crux', process.env.CRUX_API_KEY, crux],
    ['psi', process.env.PSI_API_KEY, pageSpeed],
    ['risk', process.env.WEB_RISK_API_KEY, webRisk],
    ['gsc', process.env.GSC_ACCESS_TOKEN && owns(process.env.GSC_PROPERTY, url), inspectGoogle],
  ]
  await Promise.all(
    providers.map(async ([name, enabled, fn]) => {
      if (!enabled) {
        states[name] = 'off'
        return
      }
      try {
        const result = await fn(url, signal)
        if (name === 'gsc') {
          if (result.gsc) metrics.gsc = result.gsc
          queries.push(...result.queries)
        } else if (result) metrics[name] = result
        states[name] = metrics[name] ? 'ok' : 'empty'
      } catch {
        states[name] = 'error'
      }
    }),
  )
  return { metrics, states, queries }
}

// Opt-in only: DataForSEO bills API usage. US location 2840, English, Google Ads.
export async function searchVolumes(groups, signal) {
  if (!process.env.DATAFORSEO_AUTH || !groups.length) return 'off'
  try {
    const keywords = [...new Set(groups.map((g) => g.primary).filter((word) => word.length <= 80))].slice(
      0,
      20,
    )
    const data = await json(
      'https://api.dataforseo.com/v3/keywords_data/google_ads/search_volume/live',
      signal,
      [{ location_code: 2840, language_code: 'en', keywords }],
      { Authorization: `Basic ${process.env.DATAFORSEO_AUTH}` },
    )
    const list = data.tasks?.[0]?.result
    if (!list) return 'error'
    let count = 0
    for (const group of groups) {
      const match = list.find((r) => r.keyword?.toLowerCase() === group.primary.toLowerCase())
      if (num(match?.search_volume) == null) continue
      count++
      group.volumeUS = num(match.search_volume)
      group.months = (match.monthly_searches || [])
        .slice(0, 12)
        .reverse()
        .map((row) => ({ month: `${row.year}-${row.month}`, volume: num(row.search_volume) }))
      if (!group.stats || group.stats.query === group.primary)
        group.stats = { ...group.stats, query: group.primary, volume: group.volumeUS }
    }
    return count ? 'ok' : 'empty'
  } catch {
    return 'error'
  }
}

// Separately enabled, billable, non-generative search index. Never pass URL paths,
// a private query, page text, uploaded files, or client-supplied request options.
export async function rankedKeywords(hostname, signal) {
  if (process.env.ENABLE_RANKINGS !== 'true' || !process.env.DATAFORSEO_AUTH)
    return { error: 'Chưa bật DataForSEO Labs trên máy chủ. Bạn vẫn có thể nhập bảng US của riêng mình.' }
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(hostname)) return { error: 'Tên miền không hợp lệ.' }
  const data = await json(
    'https://api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live',
    signal,
    [
      {
        target: hostname,
        location_code: 2840,
        language_code: 'en',
        item_types: ['organic'],
        limit: 100,
        order_by: ['ranked_serp_element.serp_item.etv,desc'],
      },
    ],
    { Authorization: `Basic ${process.env.DATAFORSEO_AUTH}` },
  )
  const task = data.tasks?.[0]
  if (task?.status_code !== 20000)
    return {
      error: 'Không nhận được kết quả xếp hạng từ DataForSEO. Kiểm tra tài khoản, hạn mức và cấu hình.',
    }
  const items = task.result?.[0]?.items ?? []
  const best = new Map()
  for (const item of items) {
    const hit = item.ranked_serp_element?.serp_item
    const term = item.keyword_data?.keyword
    const position = num(hit?.rank_group)
    if (hit?.type !== 'organic' || typeof term !== 'string' || !(position > 0)) continue
    const query = term.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
    if (!query || best.get(query)?.position <= position) continue
    best.set(query, {
      query,
      position,
      volume: num(item.keyword_data.keyword_info?.search_volume),
      clicks: null,
      impressions: null,
      ctr: null,
      observed: item.ranked_serp_element.last_updated_time ?? null,
    })
  }
  return { queries: [...best.values()] }
}
