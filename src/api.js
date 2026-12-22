// Optional personal access stays in memory, never in a URL, storage or a report.
let access = ''
const paths = new Set(['/api/health', '/api/audit', '/api/site-scan', '/api/search-analytics'])
export function setAccess(value) {
  access = value
}
export function hasAccess() {
  return !!access
}

export function apiError(status) {
  if (status === 404 || status === 200)
    return 'Không tìm thấy API RankLens trên máy chủ này. Nếu dùng Netlify, hãy triển khai lại từ GitHub kèm Netlify Functions, không chỉ tải thư mục dist. Đây không phải lỗi 404 của trang cần quét.'
  if (status === 403)
    return 'Máy chủ ứng dụng đã từ chối yêu cầu (HTTP 403). Chưa có kết quả của website cần kiểm tra.'
  if (status === 429) return 'Máy chủ đang giới hạn số yêu cầu. Hãy thử lại sau một phút.'
  if (status === 504) return 'Lượt kiểm tra vượt thời gian xử lý trên máy chủ.'
  return `Máy chủ RankLens không trả đúng định dạng (HTTP ${status}). Hãy kiểm tra bản triển khai Functions.`
}

export async function apiFetch(path, init = {}) {
  if (!paths.has(path)) throw new Error('Không hỗ trợ đường dẫn API này.')
  const headers = new Headers(init.headers)
  if (access) headers.set('X-RankLens-Access', encodeURIComponent(access))
  const response = await fetch(path, {
    ...init,
    headers,
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  })
  const type = response.headers.get('content-type') || ''
  if (response.status === 401) {
    access = ''
    window.dispatchEvent(new Event('ranklens:access'))
  }
  if (response.status === 404) return Response.json({ error: apiError(404) }, { status: 404 })
  if (
    type.includes('application/json') ||
    (path === '/api/site-scan' && type.includes('application/x-ndjson'))
  )
    return response
  return Response.json({ error: apiError(response.status) }, { status: response.ok ? 502 : response.status })
}
