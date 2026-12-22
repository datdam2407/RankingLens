import { clip, textCoverage } from './page.js'

const measured = (value) => Number.isFinite(value) && value >= 0
function metric(value, good, poor) {
  if (!measured(value)) return 'unknown'
  return value <= good ? 'pass' : value <= poor ? 'warn' : 'fail'
}

function vitals(add, { crux, psi }, raw) {
  const scope = crux?.level === 'origin' ? 'toàn tên miền' : 'URL'
  const fields = [
    ['lcp', 'LCP · Hiển thị nội dung lớn nhất', 2500, 4000, 'Ưu tiên ảnh chính và giảm CSS chặn hiển thị.'],
    [
      'inp',
      'INP · Phản hồi tương tác',
      200,
      500,
      'Chia nhỏ tác vụ JavaScript dài và trì hoãn mã bên thứ ba.',
    ],
    [
      'cls',
      'CLS · Độ ổn định bố cục',
      0.1,
      0.25,
      'Dành sẵn kích thước cho ảnh, quảng cáo và nội dung tải sau.',
    ],
  ]
  for (const [id, title, good, poor, fix] of fields) {
    const lab = id !== 'inp' && !measured(crux?.[id]) && measured(psi?.[id])
    const value = lab ? psi[id] : crux?.[id]
    const source = lab ? 'PSI · mô phỏng, không phải dữ liệu thực' : `CrUX · p75 ${scope}`
    const unit = id === 'cls' ? '' : ' ms'
    const number = id === 'cls' ? Number(value?.toFixed(3)) : Math.round(value)
    add(
      id,
      metric(value, good, poor),
      title,
      measured(value)
        ? `${number}${unit} · ${source}. Mục tiêu ≤ ${good}${unit}.`
        : `Chưa có ${id.toUpperCase()} từ CrUX${id === 'inp' ? '; TBT không thay thế INP' : ' hoặc PSI'}.`,
      measured(value) ? fix : 'Đối chiếu dữ liệu người dùng thực trong PageSpeed Insights.',
    )
  }
  const fieldTtfb = measured(crux?.ttfb)
  const ttfb = fieldTtfb ? crux.ttfb : raw.ttfb
  add(
    'ttfb',
    metric(ttfb, 800, 1800),
    'TTFB · Thời gian nhận byte đầu',
    measured(ttfb)
      ? `${Math.round(ttfb)} ms · ${fieldTtfb ? `CrUX p75 ${scope}` : 'lần tải này'}. Mục tiêu ≤ 800 ms.`
      : 'Không đo được thời gian phản hồi.',
    'Đo lại tại thị trường chính; tối ưu bộ nhớ đệm và thời gian tạo HTML.',
  )
  const perf = psi?.performance
  add(
    'psi-performance',
    !measured(perf) ? 'unknown' : perf >= 90 ? 'pass' : perf >= 50 ? 'warn' : 'fail',
    'Hiệu suất PageSpeed Insights',
    measured(perf)
      ? `${Math.round(perf)}/100 · Lighthouse${measured(psi.tbt) ? ` · TBT ${Math.round(psi.tbt)} ms` : ''}.`
      : 'Chưa có kết quả Lighthouse từ PSI.',
    measured(perf)
      ? 'Đối chiếu phần chẩn đoán của Lighthouse để tìm tác vụ chặn hiển thị.'
      : 'Chạy PageSpeed Insights cho URL này.',
  )
}

function mobileCheck(add, desktop, mobile) {
  if (!desktop || !mobile || !desktop.count) {
    add(
      'mobile-parity',
      'unknown',
      'Đối chiếu nội dung di động',
      'Cần cả hai bản hiển thị và nội dung máy tính để so sánh.',
      'Chạy lại trên máy tính và thiết bị di động.',
    )
    return
  }
  const ratio = textCoverage(mobile, desktop)
  const changed = []
  if (mobile.title !== desktop.title) changed.push('title')
  if (mobile.h1.join() !== desktop.h1.join()) changed.push('H1')
  const mobileTypes = new Set(mobile.schema.types)
  if (desktop.schema.types.some((type) => !mobileTypes.has(type))) changed.push('schema')
  if (mobile.canonicals.join() !== desktop.canonicals.join()) changed.push('canonical')
  const status = ratio < 0.6 ? 'fail' : ratio < 0.9 || changed.length ? 'warn' : 'pass'
  add(
    'mobile-parity',
    status,
    'Đối chiếu nội dung di động',
    `${mobile.count} từ trên di động, ${desktop.count} từ trên máy tính · độ phủ từ ước tính ${Math.round(ratio * 100)}%${changed.length ? `; khác ${changed.join(', ')}` : '; cùng title, H1 và loại schema'}.`,
    'Giữ nội dung chính, tiêu đề, canonical và dữ liệu có cấu trúc trên cả hai phiên bản.',
    'review',
  )
}

export function serving(add, { url, raw, metrics, desktopPage, mobilePage, page }) {
  const { status, headers, tls, protocol, redirects = [] } = raw
  const offline = status == null
  const unavailable = 'Bản HTML không có dữ liệu truyền tải HTTP.'
  add(
    'http-status',
    offline ? 'unknown' : status === 200 ? 'pass' : 'fail',
    offline ? 'Mã trạng thái HTTP' : `URL đích trả HTTP ${status}`,
    offline ? unavailable : `${clip(url.href)} · HTTP ${status}.`,
    'Kiểm tra khả năng truy cập và bảo đảm URL công khai trả về trang HTML với HTTP 200.',
  )
  add(
    'redirects',
    offline ? 'unknown' : redirects.length > 1 ? 'warn' : 'pass',
    'Chuỗi chuyển hướng',
    offline
      ? unavailable
      : `${redirects.length} lần chuyển hướng${redirects.length ? ` tới ${clip(url.href)}` : ''}.`,
    'Trỏ trực tiếp các liên kết đến URL cuối; gộp các bước chuyển hướng.',
  )
  const secure = url.protocol === 'https:'
  add(
    'https',
    offline ? 'unknown' : secure ? 'pass' : 'fail',
    offline ? 'Kết nối HTTPS' : secure ? 'Trang dùng HTTPS' : 'Trang chưa dùng HTTPS',
    offline ? unavailable : `Giao thức cuối: ${url.protocol.slice(0, -1).toUpperCase()}.`,
    'Cài chứng chỉ hợp lệ và chuyển hướng cố định HTTP sang HTTPS.',
  )
  add(
    'tls',
    !tls?.version ? 'unknown' : /1\.3/.test(tls.version) ? 'pass' : 'warn',
    'Phiên bản TLS',
    tls?.version || 'Chưa có thông tin bắt tay TLS.',
    'Kiểm tra cấu hình TLS 1.3 trên máy chủ và CDN.',
  )
  const from = Date.parse(tls?.validFrom)
  const to = Date.parse(tls?.validTo)
  const days = Math.ceil((to - from) / 86_400_000)
  const now = Date.now()
  const validity = !Number.isFinite(days)
    ? 'unknown'
    : from > now || to < now
      ? 'fail'
      : days > 200 || to - now < 14 * 86_400_000
        ? 'warn'
        : 'pass'
  add(
    'certificate',
    validity,
    'Thời hạn chứng chỉ HTTPS',
    validity === 'unknown'
      ? 'Chưa đọc được ngày hiệu lực.'
      : `${days} ngày, hết hạn ${new Date(to).toISOString().slice(0, 10)}. Mốc kiểm tra: ≤ 200 ngày.`,
    'Kiểm tra thời gian hiệu lực và thiết lập gia hạn tự động trước khi hết hạn.',
  )
  add(
    'protocol',
    !protocol ? 'unknown' : /^(?:HTTP\/?|h)?[23](?:\.0)?$/i.test(protocol) ? 'pass' : 'warn',
    'Giao thức truyền tải',
    protocol ? `Lần tải này dùng ${protocol}.` : 'Không xác định được phiên bản HTTP.',
    'Kiểm tra hỗ trợ HTTP/2 hoặc HTTP/3 ở máy chủ biên.',
  )
  const encoding = headers['content-encoding']
  add(
    'compression',
    offline ? 'unknown' : /\b(?:br|zstd)\b/i.test(encoding) ? 'pass' : 'warn',
    'Nén phản hồi HTML',
    offline
      ? unavailable
      : encoding
        ? `Content-Encoding: ${encoding}.`
        : 'Không có Content-Encoding trong phản hồi.',
    'Bật Brotli hoặc Zstandard khi trình khách hỗ trợ; giữ gzip làm phương án dự phòng.',
  )
  const bytes = raw.bytes ?? new TextEncoder().encode(raw.html).byteLength
  const large = bytes > 2 * 1024 ** 2 || raw.truncated
  add(
    'html-size',
    large ? 'fail' : bytes >= 1.5 * 1024 ** 2 ? 'warn' : 'pass',
    large ? 'HTML vượt giới hạn thu thập' : 'Dung lượng HTML đã giải nén',
    `${raw.truncated ? 'Đã cắt sau ' : ''}${bytes.toLocaleString('vi-VN')} byte${offline ? ' HTML' : ' gồm tiêu đề HTTP'}. Mốc khuyến nghị < 1,5 MiB; trần 2 MiB.`,
    'Bỏ dữ liệu nhúng dư thừa, tách CSS/JS dài và đặt nội dung cùng schema chính trước phần có nguy cơ bị cắt.',
  )
  vitals(add, metrics, raw)
  const viewport = page.meta('viewport')
  add(
    'viewport',
    /\bwidth\s*=\s*device-width\b/i.test(viewport) ? 'pass' : 'warn',
    'Viewport trên di động',
    viewport || 'Không tìm thấy meta viewport.',
    'Khai báo width=device-width, initial-scale=1 và cho phép phóng to.',
  )
  mobileCheck(add, desktopPage, mobilePage)
}
