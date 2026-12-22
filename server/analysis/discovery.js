import { clean, clip, httpUrl, looksHtml, textCoverage, words } from './page.js'

function social(add, page) {
  const { meta, $ } = page
  const required = ['og:title', 'og:type', 'og:url', 'og:image', 'og:description']
  const missing = required.filter((key) => !meta(key))
  const width = Number(meta('og:image:width'))
  const height = Number(meta('og:image:height'))
  const size = width && height ? `${width} × ${height} px` : 'chưa khai báo kích thước ảnh'
  const sized = width >= 1200 && height >= 630 && Math.abs(width / height - 1200 / 630) < 0.05
  const validUrls = httpUrl(meta('og:image')) && httpUrl(meta('og:url'))
  add(
    'open-graph',
    missing.length || !sized || !validUrls ? 'warn' : 'pass',
    'Thẻ chia sẻ Open Graph',
    `${missing.length ? `Thiếu ${missing.join(', ')}` : !validUrls ? 'Kiểm tra URL tuyệt đối của trang và ảnh' : 'Đủ 5 thuộc tính đã kiểm tra'} · ${size}. Chưa tải ảnh.`,
    'Hoàn thiện thẻ Open Graph và khai báo ảnh có URL tuyệt đối, tỷ lệ 1,91:1, tham khảo 1.200 × 630 px.',
  )
  const twitter = meta('twitter:card')
  add(
    'twitter-card',
    twitter === 'summary_large_image' ? 'pass' : 'warn',
    'Thẻ chia sẻ X / Twitter',
    twitter ? `twitter:card=${twitter}.` : 'Thiếu twitter:card.',
    'Dùng twitter:card=summary_large_image với ảnh đại diện rõ nét.',
  )
  const icons = $('link[rel~="icon" i][href]').toArray()
  const suitable = icons.some((icon) => {
    if (/\.svg(?:$|\?)|^data:image\/svg/i.test(icon.attribs.href)) return true
    return (icon.attribs.sizes ?? '').split(/\s+/).some((size) => {
      const [w, h] = size.toLowerCase().split('x').map(Number)
      return w === h && w > 48
    })
  })
  add(
    'favicon',
    suitable ? 'pass' : icons.length && icons.every((icon) => !icon.attribs.sizes) ? 'unknown' : 'warn',
    'Favicon vuông trên 48 px',
    icons.length
      ? `${icons.length} khai báo icon · ${suitable ? 'có SVG hoặc kích thước phù hợp' : 'chưa xác nhận kích thước phù hợp'}.`
      : 'Không tìm thấy link rel="icon".',
    'Khai báo favicon SVG hoặc ảnh vuông lớn hơn 48 × 48 px với thuộc tính sizes.',
  )
}

export function structured(add, { page, rawPage, desktopPage }) {
  const raw = rawPage.schema
  const rendered = desktopPage?.schema
  const schema = page.schema
  const invalid = Math.max(raw.invalid, rendered?.invalid ?? 0)
  const hasType = raw.jsonTypes || rendered?.jsonTypes
  add(
    'json-ld',
    invalid ? 'fail' : hasType ? 'pass' : 'warn',
    invalid ? 'Lỗi cú pháp JSON-LD' : 'JSON-LD và loại dữ liệu',
    `HTML gốc: ${raw.scripts} khối, ${raw.invalid} lỗi${rendered ? ` · DOM: ${rendered.scripts} khối, ${rendered.invalid} lỗi` : ''}. ${clip(schema.types.join(', ')) || 'Chưa thấy @type.'}`,
    invalid
      ? 'Sửa JSON không hợp lệ trong script application/ld+json; kiểm tra dấu phẩy, nháy và ký tự thoát.'
      : 'Thêm loại schema phù hợp nội dung thực; kiểm tra bằng trình xác thực Schema.org.',
  )
  const jsOnly = !raw.jsonTypes && rendered?.jsonTypes > 0
  add(
    'schema-ssr',
    jsOnly ? 'fail' : raw.jsonTypes ? 'pass' : 'unknown',
    jsOnly ? 'Schema chỉ xuất hiện sau JavaScript' : 'Schema trong HTML ban đầu',
    `HTML gốc: ${raw.jsonTypes} loại JSON-LD · DOM: ${rendered ? rendered.jsonTypes : 'chưa đo'}.`,
    'Xuất JSON-LD chính ngay trong phản hồi HTML từ máy chủ.',
  )
  add(
    'schema-graph',
    !schema.jsonTypes ? 'unknown' : schema.graph && schema.ids ? 'pass' : 'warn',
    'Liên kết thực thể trong JSON-LD',
    `${schema.graph ? 'Có' : 'Chưa có'} @graph · ${schema.ids} khai báo @id. Đây là gợi ý tổ chức dữ liệu.`,
    'Khi có nhiều thực thể, dùng @id nhất quán để liên kết chúng trong @graph.',
    'review',
  )
  const headline = clean(schema.nodes.find((n) => typeof n.headline === 'string')?.headline)
  const visible = headline && page.text.toLowerCase().includes(headline.toLowerCase())
  add(
    'schema-match',
    !headline ? 'unknown' : visible ? 'pass' : 'warn',
    'Đối chiếu schema với nội dung hiển thị',
    headline
      ? `${visible ? 'Có' : 'Chưa thấy'} tiêu đề “${clip(headline)}” trong văn bản chính.`
      : 'Không có headline để đối chiếu tự động.',
    'So sánh tên, giá, ngày và nội dung khai báo với thông tin người đọc thực sự nhìn thấy.',
    'review',
  )
  if (schema.types.some((t) => /^(FAQPage|HowTo)$/i.test(t))) {
    add(
      'schema-results',
      'unknown',
      'Phạm vi hiển thị FAQ / HowTo',
      'Có FAQPage hoặc HowTo. Cú pháp hợp lệ không bảo đảm kết quả nhiều định dạng.',
      'Giữ nội dung hữu ích, không phụ thuộc vào kết quả nhiều định dạng FAQ hoặc HowTo.',
      'manual',
    )
  }
  social(add, page)
}

function llms(add, file) {
  if (!file || file.status !== 200 || file.truncated) {
    add(
      'llms',
      'unknown',
      'llms.txt · tệp tùy chọn',
      `${file ? `HTTP ${file.status}${file.truncated ? ' · tệp bị cắt' : ''}` : 'Chưa có dữ liệu'}. Không tính điểm khi thiếu tệp.`,
      'Chỉ triển khai nếu hữu ích cho hệ thống sử dụng tệp này; Google không yêu cầu llms.txt.',
    )
    return
  }
  const html = looksHtml(file)
  const heading = /^#\s+\S/m.test(file.text)
  const links = /\[[^\]\n]{1,200}\]\(https?:\/\/[^)\s]+\)/i.test(file.text)
  add(
    'llms',
    html ? 'fail' : heading && links ? 'pass' : 'warn',
    html ? 'llms.txt trả về HTML (soft 404)' : 'Cấu trúc llms.txt',
    html
      ? 'HTTP 200 nhưng nội dung giống trang HTML, không phải tệp Markdown.'
      : `HTTP 200 · ${heading ? 'có' : 'thiếu'} tiêu đề Markdown · ${links ? 'có' : 'thiếu'} liên kết tài liệu.`,
    'Nếu không dùng, trả 404. Nếu có, xuất Markdown với tiêu đề và liên kết tài liệu; đây không phải yêu cầu của Google.',
  )
}

export function aiSearch(add, { page, rawPage, desktopPage, files }) {
  const total = desktopPage?.count
  const rawCount = rawPage.count
  const ratio = textCoverage(rawPage, desktopPage)
  add(
    'raw-coverage',
    ratio === null ? 'unknown' : ratio < 0.6 ? 'fail' : ratio < 0.9 ? 'warn' : 'pass',
    ratio !== null && ratio < 0.6
      ? 'HTML gốc thiếu hơn 40% văn bản'
      : 'Tỷ lệ văn bản trước khi chạy JavaScript',
    `HTML gốc: ${rawCount} từ · DOM: ${desktopPage ? `${total} từ` : 'chưa đo'}${total ? ` · độ phủ từ ước tính ${Math.round(ratio * 100)}%` : ''}. Đối chiếu tần suất từ trên tối đa 120.000 ký tự đầu.`,
    'Đối chiếu bản dựng trình duyệt. Kết xuất phía máy chủ để giữ ít nhất 90% văn bản chính trong HTML gốc.',
  )
  const first = clean(page.main.find('p').first().text())
  const length = words(first).length
  const blocks = page.main.find('table, ul, ol, dl').length
  add(
    'answer-first',
    !page.count ? 'unknown' : (length >= 15 && length <= 100) || blocks ? 'pass' : 'warn',
    'Đoạn mở đầu và khối dễ trích dẫn',
    `Đoạn đầu ${length} từ · ${blocks} bảng hoặc danh sách. Chưa xác minh đoạn đầu có trả lời đúng câu hỏi.`,
    'Đưa câu trả lời trực tiếp lên đầu; dùng danh sách hoặc bảng có tiêu đề nếu phù hợp.',
    'review',
  )
  llms(add, files.llms)
  const main = page.$('main, [role="main"]').length
  const nav = page.$('nav, [role="navigation"]').length
  add(
    'landmarks',
    main === 1 && page.lang && page.h1.length ? 'pass' : 'warn',
    'Cấu trúc ngữ nghĩa hỗ trợ truy cập',
    `${main} vùng main · ${nav} vùng điều hướng · lang=${clip(page.lang) || 'chưa khai báo'}. Chưa xác minh cây trợ năng thực tế.`,
    'Dùng một main, ngôn ngữ trang và tiêu đề có nghĩa; kiểm tra cây trợ năng trong trình duyệt.',
    'review',
  )
  add(
    'webmcp',
    'unknown',
    'WebMCP · tích hợp tùy chọn',
    page.webMcp
      ? 'Có dấu hiệu đăng ký công cụ. Chưa kiểm chứng hoạt động.'
      : 'Không thấy khai báo WebMCP trong HTML.',
    'Nếu trang cung cấp công cụ cho tác nhân AI, kiểm tra giao diện khai báo, quyền và bước xác nhận.',
    'manual',
  )
}
