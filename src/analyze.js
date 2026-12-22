// Keep the file analyzer available even when the preview has no network access.
import HtmlWorker from './html.worker.js?worker&inline'

function checkFile(url, html, signal) {
  return new Promise((resolve, reject) => {
    const worker = new HtmlWorker()
    const finish = (result) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      worker.terminate()
      resolve(result)
    }
    const timer = setTimeout(() => finish({ error: 'HTML quá phức tạp để phân tích trong 15 giây.' }), 15000)
    const cancel = () => {
      clearTimeout(timer)
      worker.terminate()
      reject(new DOMException('Đã hủy', 'AbortError'))
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = (e) => finish(e.data)
    worker.onerror = () => finish({ error: 'Trình duyệt không khởi tạo được bộ đọc HTML.' })
    worker.postMessage({ url, html })
  })
}

export async function requestReport(target, html, signal, comparison = false) {
  let url
  try {
    const value = target.trim()
    if (/\s|\\/.test(value) || /^(?!https?:\/\/)[a-z]+:/i.test(value)) throw new Error()
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
    if (
      !url.hostname.includes('.') ||
      url.username ||
      url.password ||
      url.port ||
      !/^https?:$/.test(url.protocol)
    )
      throw new Error()
    url.hash = ''
  } catch {
    return { error: 'Vui lòng nhập URL hợp lệ, ví dụ https://example.com/bai-viet/.' }
  }
  if (html !== undefined) return checkFile(url.href, html, signal)
  const response = await fetch('/api/audit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: url.href, comparison }),
    signal,
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    const reason =
      response.status === 403
        ? 'Môi trường xem trước từ chối yêu cầu kiểm tra (HTTP 403).'
        : `Máy chủ kiểm tra không phản hồi đúng định dạng (HTTP ${response.status}).`
    return {
      error: `${reason} Chưa có kết quả mới. Bạn có thể kiểm tra HTML của mình ngay trong trình duyệt.`,
    }
  }
  return response.json()
}
