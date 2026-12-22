import { queryKey } from '../shared/queries.js'
import { mergeResearch, providerSource, publicKeywords, searchIntent } from '../shared/research.js'

const endpoint = 'https://api.dataforseo.com/v3/dataforseo_labs/google/keyword_overview/live'
const failed =
  'Không nhận được số liệu từ DataForSEO Labs. Kiểm tra tài khoản, hạn mức và kết nối trước khi thử lại.'
const metric = (n, max = Number.MAX_SAFE_INTEGER) => (Number.isFinite(n) && n >= 0 && n <= max ? n : null)

function observation(item) {
  const info = item.keyword_info
  const months = Array.isArray(info?.monthly_searches)
    ? info.monthly_searches
        .filter((m) => Number.isInteger(m?.year) && Number.isInteger(m.month) && m.month >= 1 && m.month <= 12)
        .sort((a, b) => a.year - b.year || a.month - b.month)
        .slice(-12)
    : []
  const date = (m) => `${m.month}/${m.year}`
  const values = months.map((m) => metric(m.search_volume))
  return {
    keyword: item.keyword,
    source: providerSource,
    volume: metric(info?.search_volume),
    cpc: metric(info?.cpc),
    // keyword_info.competition measures paid competition, not organic difficulty.
    kd: metric(item.keyword_properties?.keyword_difficulty, 100),
    intent: searchIntent(item.search_intent_info?.main_intent),
    trend:
      values.filter((v) => v != null).length >= 2
        ? {
            values,
            unit: 'Lượt tìm',
            period: `${date(months[0])} → ${date(months.at(-1))}`,
          }
        : null,
  }
}

// This endpoint is deliberately separate from audits, report data and imports.
// Allow one fixed paid task only; never echo provider errors, responses or auth.
export async function researchKeywords(body, signal) {
  if (body?.confirm !== true || Object.keys(body).some((key) => !['keywords', 'confirm'].includes(key)))
    return { error: 'Chỉ gửi danh sách từ khóa công khai sau khi xác nhận chi phí.' }
  let keywords
  try {
    keywords = publicKeywords(body.keywords)
  } catch (err) {
    return { error: err.message }
  }
  if (process.env.ENABLE_KEYWORD_RESEARCH !== 'true' || !process.env.DATAFORSEO_AUTH?.trim())
    return { error: 'Chưa bật tra cứu trả phí trên máy chủ. Bạn vẫn có thể nhập CSV hoặc tạo gợi ý cục bộ.' }
  if (signal?.aborted) return { error: 'Đã hủy tra cứu.' }
  try {
    const timeout = AbortSignal.timeout(18000)
    const response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${process.env.DATAFORSEO_AUTH}` },
      body: JSON.stringify([{ keywords, location_code: 2840, language_code: 'en' }]),
    })
    if (!response.ok) return { error: failed }
    const payload = await response.json()
    const task = payload.tasks?.[0]
    if ((payload.status_code != null && payload.status_code !== 20000) || task?.status_code !== 20000)
      return { error: failed }
    const items = task.result?.[0]?.items || []
    const requested = new Set(keywords)
    const rows = mergeResearch(items.filter((item) => requested.has(queryKey(item?.keyword))).map(observation))
    return { rows }
  } catch {
    return { error: failed }
  }
}
