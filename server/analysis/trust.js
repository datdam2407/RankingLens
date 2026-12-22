import { clean, clip, unique } from './page.js'

const textValue = (value) => (typeof value === 'string' ? clean(value) : '')

function dates(add, page, article) {
  const { $, schema } = page
  const read = (selector) => {
    const el = $(selector).first()
    return clean(el.attr('datetime') || el.attr('content') || el.text())
  }
  const published =
    read('[itemprop="datePublished"], time.published, time[pubdate]') ||
    page.meta('article:published_time') ||
    (article ? read('article time[datetime]:not(.updated)') : '')
  const updated = read('[itemprop="dateModified"], time.updated') || page.meta('article:modified_time')
  const node = schema.nodes.find((n) => n.datePublished || n.dateModified)
  const rawPublished = textValue(node?.datePublished)
  const rawUpdated = textValue(node?.dateModified)
  const values = unique([published, updated, rawPublished, rawUpdated])
  const timestamp = (v) => (/^\d{4}-\d\d-\d\d/.test(v) ? Date.parse(v) : NaN)
  const match = (a, b) => !a || !b || a.slice(0, 10) === b.slice(0, 10) || timestamp(a) === timestamp(b)
  const reversed = (a, b) => timestamp(a) > timestamp(b)
  const future = values.some((v) => timestamp(v) > Date.now() + (v.length === 10 ? 86_400_000 : 0))
  const mismatch = !match(published, rawPublished) || !match(updated, rawUpdated)
  const invalid = values.some((v) => !Number.isFinite(timestamp(v)))
  const conflict = reversed(published, updated) || reversed(rawPublished, rawUpdated)
  const paired = !!((published && rawPublished) || (updated && rawUpdated))
  const status =
    future || conflict
      ? 'fail'
      : !article && !values.length
        ? 'unknown'
        : invalid || mismatch || !paired
          ? 'warn'
          : 'pass'
  const summary = (...parts) => parts.map((v) => clip(v, 30) || '—').join(' / ')
  add(
    'dates',
    status,
    future
      ? 'Ngày xuất bản hoặc cập nhật ở tương lai'
      : conflict
        ? 'Ngày cập nhật sớm hơn ngày đăng'
        : 'Ngày đăng và cập nhật',
    values.length
      ? `Đăng / cập nhật · HTML: ${summary(published, updated)} · JSON-LD: ${summary(rawPublished, rawUpdated)}.`
      : 'Không tìm thấy ngày xuất bản hoặc cập nhật có cấu trúc.',
    'Đối chiếu ngày thực tế, dùng time datetime và đồng bộ datePublished, dateModified với múi giờ chính xác.',
    'review',
  )
}

export function trust(add, { page, desktop, mobile, tool, knownUrl, files }) {
  const { $, schema, text, links } = page
  const policy = files.security
  if (policy?.status === 200 && !policy.truncated) {
    const contact = /^Contact:\s*\S+/im.test(policy.text)
    const expires = policy.text.match(/^Expires:[ \t]*([^\r\n]+)/im)?.[1]
    add(
      'security-txt',
      'unknown',
      'Kênh thông báo bảo mật · tùy chọn',
      `security.txt · ${contact ? 'có' : 'chưa thấy'} trường Contact · ${Date.parse(expires) > Date.now() ? 'có ngày Expires còn hiệu lực' : 'cần kiểm tra ngày Expires'}. Không tính điểm.`,
      'Nếu duy trì security.txt, xác nhận định kỳ thông tin liên hệ và thời hạn công bố.',
      'review',
    )
  }
  const article =
    $('article').length > 0 ||
    schema.types.some((t) => /article|posting/i.test(t)) ||
    page.meta('og:type') === 'article'
  const author = schema.nodes.find((n) => n.author)?.author
  const person = Array.isArray(author) ? author[0] : author
  const byline = $('[rel~="author" i], [itemprop="author"], .byline, .author').first()
  const name = clean(byline.text() || page.meta('author') || textValue(person?.name) || textValue(person))
  const bio =
    byline.attr('href') ||
    byline.find('a[href]').attr('href') ||
    textValue(person?.url) ||
    links.find((link) => /\/(?:author|tac-gia)\//i.test(link.href))?.href
  add(
    'author',
    !article && !name ? 'unknown' : name && bio ? 'pass' : 'warn',
    'Tác giả và trang tiểu sử',
    name
      ? `${clip(name, 80)} · ${bio ? clip(bio) : 'chưa thấy liên kết hồ sơ'}.`
      : `Chưa nhận diện tác giả${article ? ' cho bài viết' : '; có thể không áp dụng'}.`,
    'Với nội dung biên tập, hiển thị tên người viết và liên kết tới tiểu sử, chuyên môn liên quan.',
    'review',
  )
  dates(add, page, article)
  const citations = knownUrl ? links.filter((link) => link.main && !link.local).length : 0
  const data = page.main.find('cite, blockquote[cite], table, figure').length
  add(
    'citations',
    citations || data ? 'pass' : article ? 'warn' : 'unknown',
    'Dấu hiệu dẫn nguồn và bằng chứng',
    `${citations} liên kết ngoài phần thân · ${data} bảng, hình hoặc trích dẫn. Chưa xác minh chất lượng nguồn.`,
    'Đối chiếu số liệu với nguồn gốc và bổ sung bằng chứng trải nghiệm trực tiếp khi có.',
    'review',
  )
  const editorial = links.find((link) =>
    /editorial|fact[- ]check|bi[eê]n[- ]t[aậ]p|kiểm chứng/i.test(link.label),
  )
  add(
    'editorial',
    editorial ? 'pass' : article ? 'warn' : 'unknown',
    'Chính sách biên tập',
    editorial ? clip(editorial.href) : 'Không thấy liên kết chính sách biên tập trong trang.',
    'Với trang xuất bản, công khai quy trình kiểm chứng, chỉnh sửa và cách báo lỗi.',
    'review',
  )
  const residue = text.match(
    /\b(?:as an ai language model|as an ai assistant,? i (?:can['’]t|cannot)|lorem ipsum dolor sit amet|\[insert (?:name|title|source) here)|là một mô hình ngôn ngữ ai/i,
  )
  add(
    'editorial-residue',
    residue ? 'fail' : 'unknown',
    residue ? 'Có dấu hiệu bản nháp chưa biên tập' : 'Dấu vết văn bản mẫu',
    residue
      ? `Phát hiện cụm “${clip(residue[0])}”. Cần xác minh ngữ cảnh.`
      : text
        ? 'Không gặp các mẫu câu giữ chỗ đã kiểm tra. Không kết luận tác giả là người hay AI.'
        : 'Không có văn bản để rà soát.',
    'Đọc lại ngữ cảnh và thay câu mẫu, lời nhắc hoặc câu trả lời thô bằng nội dung đã kiểm chứng.',
    'review',
  )
  const errors = (desktop?.jsErrors ?? 0) + (mobile?.jsErrors ?? 0)
  add(
    'interaction',
    errors ? 'warn' : 'unknown',
    'Chức năng tương tác chính',
    errors
      ? `${errors} lỗi JavaScript lúc tải. Chưa xác nhận chức năng bị hỏng.`
      : `Chưa thực hiện thao tác ${tool ? 'với công cụ' : 'trên trang'}.`,
    'Thử luồng chính trên di động và máy tính, gồm cả nhập sai dữ liệu và thao tác bằng bàn phím.',
    errors ? 'review' : 'manual',
  )
}

export function external(add, { metrics, page }) {
  const org = page.schema.nodes.find((n) =>
    [n['@type']]
      .flat()
      .some(
        (t) => typeof t === 'string' && /(?:Organization|LocalBusiness|Corporation|Brand|WebSite)$/.test(t),
      ),
  )
  const brand = textValue(org?.name) || page.meta('og:site_name')
  const sameAs = [org?.sameAs].flat().filter((v) => typeof v === 'string' && /^https?:\/\//i.test(v))
  add(
    'entity',
    !brand ? 'unknown' : sameAs.length ? 'pass' : 'warn',
    'Thực thể thương hiệu',
    brand
      ? `${clip(brand, 100)} · ${sameAs.length} URL sameAs trong JSON-LD.`
      : 'Không nhận diện được tên thương hiệu từ schema hoặc og:site_name.',
    'Kiểm tra tên, logo, URL chính thức và sameAs trỏ đến hồ sơ thương hiệu đáng tin cậy.',
    'review',
  )
  const unsafe = metrics.risk?.unsafe
  add(
    'web-risk',
    typeof unsafe !== 'boolean' ? 'unknown' : unsafe ? 'fail' : 'pass',
    unsafe ? 'Web Risk cảnh báo URL' : 'Google Web Risk',
    unsafe === true
      ? 'Dịch vụ báo URL không an toàn.'
      : unsafe === false
        ? 'Không có cảnh báo trong lần tra cứu này.'
        : 'Không có kết quả tra cứu Web Risk.',
    unsafe
      ? 'Tạm ngưng điều hướng đến URL, xử lý cảnh báo và yêu cầu đánh giá lại.'
      : 'Kết nối Web Risk để kiểm tra URL này.',
  )
  const gsc = metrics.gsc
  const verdict = gsc?.verdict
  add(
    'gsc',
    verdict === 'PASS'
      ? 'pass'
      : verdict === 'FAIL'
        ? 'fail'
        : ['PARTIAL', 'NEUTRAL'].includes(verdict)
          ? 'warn'
          : 'unknown',
    'Lập chỉ mục trên Google Search Console',
    gsc
      ? unique([verdict, gsc.coverage, gsc.googleCanonical]).join(' · ') || 'Chưa có kết luận.'
      : 'Chưa có kết quả URL Inspection cho thuộc tính này.',
    'Dùng URL Inspection với tài khoản có quyền để đối chiếu trạng thái lập chỉ mục và canonical do Google chọn.',
  )
  add(
    'bing',
    'unknown',
    'Bing Webmaster Tools',
    'Chưa có dữ liệu lập chỉ mục từ Bing.',
    'Kiểm tra URL và sơ đồ trang trong Bing Webmaster Tools.',
    'manual',
  )
  add(
    'mentions',
    'unknown',
    'Nhắc tên thương hiệu và backlink',
    'Không thể suy ra nguồn giới thiệu từ một trang đích.',
    'Đối chiếu báo cáo liên kết và tìm các lượt nhắc thương hiệu trên báo chí, diễn đàn và Reddit.',
    'manual',
  )
}
