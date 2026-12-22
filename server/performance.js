import { performanceRow, rowLimit } from '../shared/performance.js'

async function post(url, authorization, body, signal) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: authorization },
    body: JSON.stringify(body),
    redirect: 'error',
    signal,
  })
  if (!response.ok) throw new Error('Provider unavailable')
  return response.json()
}

function deadline(signal) {
  const timeout = AbortSignal.timeout(35000)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

// Search Analytics dates are inclusive and based on Pacific time. Leave the
// latest three days out and request final data only, even across DST changes.
function pacificDate() {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' }).format(new Date())
  return (days) => new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10)
}

async function period(url, auth, start, end, signal) {
  const rows = []
  const size = 25000
  for (let startRow = 0; startRow < rowLimit; startRow += size) {
    const response = await post(
      url,
      auth,
      {
        startDate: start,
        endDate: end,
        type: 'web',
        dataState: 'final',
        aggregationType: 'byPage',
        dimensions: ['query', 'page'],
        startRow,
        rowLimit: size,
        dimensionFilterGroups: [
          { filters: [{ dimension: 'country', operator: 'equals', expression: 'usa' }] },
        ],
      },
      signal,
    )
    const batch = response.rows ?? []
    if (!Array.isArray(batch) || batch.length > size) throw new Error('Invalid report')
    for (const values of batch) {
      const [query, page] = values.keys
      const row = performanceRow(query, page, values)
      if (
        !row.query ||
        !row.page ||
        ![row.clicks, row.impressions, row.ctr, row.position].every(Number.isFinite) ||
        row.position <= 0 ||
        row.clicks < 0 ||
        row.clicks > row.impressions ||
        row.ctr < 0 ||
        row.ctr > 1
      )
        throw new Error('Invalid observation')
      rows.push(row)
    }
    if (batch.length < size) break
  }
  return { start, end, rows, capped: rows.length >= rowLimit, filtered: true }
}

export async function loadPerformance(body, signal) {
  if (body?.confirm !== true) return { error: 'Cần xác nhận đọc dữ liệu Search Console.' }
  const { ENABLE_GSC_REPORTS, GSC_PROPERTY, GSC_ACCESS_TOKEN } = process.env
  if (ENABLE_GSC_REPORTS !== 'true' || !GSC_PROPERTY || !GSC_ACCESS_TOKEN)
    return { error: 'Máy chủ chưa bật báo cáo Search Console. Bạn có thể dùng bảng CSV đã lọc theo Mỹ.' }
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(GSC_PROPERTY)}/searchAnalytics/query`
  const auth = `Bearer ${GSC_ACCESS_TOKEN}`
  const date = pacificDate(),
    limit = deadline(signal)
  try {
    const current = await period(url, auth, date(30), date(3), limit)
    if (!current.rows.length)
      return { error: 'Search Console chưa có dòng Query × Page tại Mỹ cho kỳ này.' }
    const previous = await period(url, auth, date(58), date(31), limit)
    return { current, previous }
  } catch {
    signal?.throwIfAborted()
    return {
      error: 'Không đọc được Search Console. Kiểm tra quyền của thuộc tính, mã truy cập và hạn mức.',
    }
  }
}
