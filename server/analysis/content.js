import { syllable } from 'syllable'
import { clip } from './page.js'

function textMetadata(add, page, desktop) {
  const fields = [
    [
      'title',
      'Title',
      page.title,
      50,
      60,
      desktop?.titlePx,
      580,
      'Viết tiêu đề riêng cho trang, đưa chủ đề chính lên đầu.',
    ],
    [
      'description',
      'Meta description',
      page.description,
      120,
      160,
      desktop?.descriptionPx,
      920,
      'Tóm tắt lợi ích cụ thể của trang bằng 1–2 câu.',
    ],
  ]
  for (const [id, label, text, min, max, pixels, limit, fix] of fields) {
    const length = [...text].length
    const width = Number.isFinite(pixels) && pixels > 0 ? Math.round(pixels) : null
    const count = page.$(id === 'title' ? 'head title' : 'meta[name="description" i]').length
    const warning = count > 1 || length < min || length > max || width > limit
    const status = !length && id === 'title' ? 'fail' : !length || warning ? 'warn' : 'pass'
    const summary = `${count > 1 ? `${count} thẻ · ` : ''}${length} ký tự${width ? ` · ${width} px (ước tính)` : ' · chưa đo chiều rộng'}`
    add(
      id,
      status,
      !length ? `Thiếu ${label}` : count > 1 ? `Trùng thẻ ${label}` : `${label} · ${length} ký tự`,
      length ? `${summary}. “${clip(text)}”` : 'Không tìm thấy nội dung thẻ.',
      `${fix} Dùng một thẻ; tham khảo ${min}–${max} ký tự và ≤ ${limit} px.`,
    )
  }
}

function headings(add, { h1, headings }) {
  const count = headings.filter((h) => h.level === 1).length
  add(
    'h1',
    !h1.length ? 'fail' : count === 1 ? 'pass' : 'warn',
    !h1.length ? 'Thiếu H1 có nội dung' : `${count} thẻ H1 trên trang`,
    h1.length ? clip(h1.join(' · ')) : `${count} thẻ H1, không có tiêu đề đọc được.`,
    'Đặt một H1 mô tả chủ đề chính ở đầu phần nội dung.',
  )
  const footer = headings.filter((h) => h.footer && h.level === 2).length
  const empty = headings.filter((h) => !h.text).length
  const skipped = headings.filter((h, i) => h.level > (headings[i - 1]?.level ?? 0) + 1).length
  const issue = !!(footer || empty || skipped)
  add(
    'heading-order',
    !headings.length ? 'unknown' : issue ? 'warn' : 'pass',
    'Phân cấp H1–H6',
    `${headings.length} tiêu đề · ${skipped} lần nhảy cấp · ${empty} thẻ rỗng · ${footer} H2 ở chân trang.`,
    'Sắp xếp tiêu đề theo cấp nội dung; rà lại H2 trang trí ở chân trang, không dùng tiêu đề chỉ để tạo kiểu.',
    'review',
  )
}

function readability(add, { text, lang }) {
  // Flesch coefficients and the syllable dictionary are for English prose only.
  const sample = text.slice(0, 24_000)
  const tokens = sample.match(/[a-z]+(?:['’][a-z]+)?/gi) ?? []
  const sentences = sample.match(/[.!?]+(?:[”"’')\]]+)?(?=\s|$)/g)?.length ?? 0
  const english = /^en(?:-|$)/i.test(lang)
  if (!english || tokens.length < 100 || sentences < 3) {
    add(
      'readability',
      'unknown',
      'Độ dễ đọc Flesch–Kincaid',
      !english
        ? `Ngôn ngữ: ${lang || 'không xác định'}. Công thức này chỉ dùng cho tiếng Anh.`
        : 'Cần đoạn văn tiếng Anh ít nhất 100 từ và 3 câu.',
      'Đọc thử với người dùng mục tiêu; xem xét độ dài câu và thuật ngữ chuyên ngành.',
      'review',
    )
    return
  }
  const syllables = tokens.reduce((sum, word) => sum + syllable(word.slice(0, 80)), 0)
  const grade = (0.39 * tokens.length) / sentences + (11.8 * syllables) / tokens.length - 15.59
  const ease = 206.835 - (1.015 * tokens.length) / sentences - (84.6 * syllables) / tokens.length
  add(
    'readability',
    grade > 8.5 || ease < 60 ? 'warn' : 'pass',
    'Độ dễ đọc Flesch–Kincaid',
    `Ước tính cấp lớp ${grade.toFixed(1)} · FRE ${ease.toFixed(1)} trên mẫu ${tokens.length} từ. Mốc tham khảo: lớp 7–8.`,
    'Chia câu dài và giải thích thuật ngữ; điều chỉnh độ khó theo độc giả thực tế.',
    'review',
  )
}

function images(add, { $, images, main, missingAlt }) {
  const count = images.length
  const empty = images.filter((img) => img.alt === '').length
  add(
    'image-alt',
    !count ? 'unknown' : missingAlt === count ? 'fail' : missingAlt ? 'warn' : 'pass',
    missingAlt ? `${missingAlt} ảnh thiếu thuộc tính alt` : 'Văn bản thay thế cho ảnh',
    count
      ? `${missingAlt}/${count} ảnh thiếu alt; ${empty} ảnh có alt rỗng, có thể là ảnh trang trí.`
      : 'Không tìm thấy thẻ img.',
    'Mô tả ý nghĩa ảnh bằng alt; chỉ dùng alt rỗng cho ảnh trang trí.',
  )
  if (!count) return
  const nextGen = images.filter((img) =>
    /\.(?:webp|avif)(?:[?\s#,]|$)/i.test(`${img.src ?? ''} ${img.srcset ?? ''}`),
  ).length
  const sources = $('picture source[type="image/avif" i],picture source[type="image/webp" i]').length
  add(
    'modern-images',
    nextGen || sources ? 'pass' : 'warn',
    'Định dạng AVIF hoặc WebP',
    `${nextGen}/${count} ảnh có URL AVIF/WebP · ${sources} nguồn thay thế trong picture. Chưa xác minh MIME thực.`,
    'Cung cấp phiên bản AVIF/WebP qua picture hoặc CDN khi phù hợp.',
    'review',
  )
  const hero = main.find('img[fetchpriority="high" i]').first()[0] ?? main.find('img').first()[0]
  if (!hero) return
  const attr = hero.attribs
  const sizes = [...(attr.srcset ?? '').matchAll(/\s(\d+)w\b/g)].map((m) => Number(m[1]))
  const width = sizes.reduce((max, size) => Math.max(max, size), Number.parseInt(attr.width, 10) || 0)
  const high = attr.fetchpriority?.toLowerCase() === 'high'
  const lazy = attr.loading?.toLowerCase() === 'lazy'
  add(
    'hero-image',
    !width && !high && !lazy ? 'unknown' : high && width >= 1200 && !lazy ? 'pass' : 'warn',
    'Ảnh chính dự kiến',
    `${width ? `Khai báo tối đa ${width} px` : 'Không có kích thước khai báo'} · fetchpriority=${attr.fetchpriority ?? 'auto'} · loading=${attr.loading ?? 'auto'}. Chưa xác nhận phần tử LCP.`,
    'Nếu đây là ảnh LCP, tránh lazy-load và cân nhắc fetchpriority="high". Chuẩn bị nguồn ảnh lớn từ 1.200 px.',
    'review',
  )
}

export function isTool(page, url) {
  const controls = page.main.find(
    'input:not([type="hidden"]), textarea, select, [contenteditable="true"], canvas',
  ).length
  const software = page.schema.types.some((type) => /^(?:Web|Software)Application$/i.test(type))
  const label = `${page.h1[0] ?? ''} ${page.title} ${url.pathname}`
  return (
    controls > 0 &&
    (software ||
      /\b(?:calculator|checker|converter|generator|validator|tool|editor|timer|calculators)\b|công cụ|máy tính|chuyển đổi|bộ đếm|kiểm tra/i.test(
        label,
      ) ||
      page.main.find('input[type="number"],input[type="range"]').length >= 2)
  )
}

export function content(add, { url, knownUrl, page, desktop, tool }) {
  textMetadata(add, page, desktop)
  headings(add, page)
  const noisy =
    /[A-Z_]|\/\//.test(url.pathname) || /(?:[?&])(?:utm_\w+|fbclid|gclid|sessionid)=/i.test(url.search)
  add(
    'url-format',
    !knownUrl ? 'unknown' : noisy ? 'warn' : 'pass',
    'Đường dẫn URL',
    knownUrl ? clip(`${url.pathname}${url.search}`) : 'Không có URL gốc cho bản HTML này.',
    'Dùng đường dẫn ổn định, dễ đọc, loại thông số theo dõi khỏi liên kết nội bộ. Tránh đổi URL chỉ vì hình thức.',
    'review',
  )
  add(
    'links',
    page.broken || (knownUrl && !page.internal) ? 'warn' : page.links.length ? 'pass' : 'unknown',
    'Liên kết có thể thu thập',
    knownUrl
      ? `${page.internal} nội bộ · ${page.external} bên ngoài · ${page.broken} thẻ a thiếu đích HTTP hợp lệ.`
      : `${page.links.length} liên kết có đích · ${page.broken} thẻ a thiếu đích.`,
    'Dùng thẻ a có href thật để điều hướng; dùng button cho các hành động JavaScript.',
  )
  const depth = tool ? 'unknown' : page.count < 100 ? 'fail' : page.count < 300 ? 'warn' : 'pass'
  add(
    'content-depth',
    depth,
    depth === 'fail' ? 'Nội dung chính quá ngắn' : 'Chiều sâu nội dung',
    `${page.count.toLocaleString('vi-VN')} từ ước tính${tool ? '; có dấu hiệu trang công cụ, không chấm theo độ dài' : '; mốc rà soát 100/300 từ, không phải tiêu chí xếp hạng'}.`,
    tool
      ? 'Kiểm tra hướng dẫn, dữ liệu đầu vào và tính hữu ích của kết quả.'
      : 'Đáp ứng đầy đủ mục đích tìm kiếm bằng câu trả lời, ví dụ và bằng chứng thực tế; không kéo dài chỉ để đủ số từ.',
    'review',
  )
  readability(add, page)
  images(add, page)
}
