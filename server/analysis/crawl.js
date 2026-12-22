import robotsParser from 'robots-parser'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { clip, httpUrl, looksHtml, unique } from './page.js'

const robotLimit = 500 * 1024
const searchBots = ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot']
const datePattern = /^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/
function validLastmod(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false
  const timestamp = Date.parse(value)
  const day = Date.parse(value.slice(0, 10))
  return (
    Number.isFinite(timestamp) &&
    new Date(day).toISOString().startsWith(value.slice(0, 10)) &&
    timestamp <= Date.now()
  )
}

// Prevent expansion of an unusually large user-agent group into a rule per
// (bot, path) pair. A bounded, inconclusive result is better than a false pass.
export function excessiveRules(text) {
  let agents = 0
  let rules = 0
  let grouped = false
  for (const line of text.split(/[\r\n]/)) {
    if (/^\s*user-agent\s*:/i.test(line)) {
      agents = grouped ? agents + 1 : 1
      grouped = true
    } else if (/^\s*(?:disallow|allow)\s*:/i.test(line)) {
      rules += agents * Math.max(1, line.length)
      grouped = false
      if (rules > 2_000_000) return true
    }
  }
  return false
}

export function robots(add, ai, { files, url }) {
  const file = files.robots
  const encoded = new TextEncoder().encode(file?.text ?? '')
  const bytes = encoded.byteLength
  const absent = [404, 410].includes(file?.status)
  const oversized = bytes > robotLimit || Boolean(file?.truncated && bytes >= robotLimit)
  const html = file?.status === 200 && looksHtml(file)
  const unknown = !absent && (file?.status !== 200 || html || (file.truncated && !oversized))
  let source = file?.text ?? ''
  if (bytes > robotLimit || file?.truncated) {
    const prefix = new TextDecoder().decode(encoded.subarray(0, robotLimit))
    source = prefix.slice(0, Math.max(prefix.lastIndexOf('\n'), prefix.lastIndexOf('\r')) + 1)
  }
  const hasAgent = /^[ \t\uFEFF]*user-agent[ \t]*:[ \t]*(?:[*]|[\w-]+)/im.test(source)
  const recognizable =
    hasAgent || source.split(/[\r\n]/).every((line) => /^\s*(?:#|sitemap\s*:|$)/i.test(line))
  const valid = !unknown && !absent && !oversized && !source.includes('�') && hasAgent
  const info = !file
    ? 'Chưa đọc được robots.txt.'
    : `HTTP ${file.status}${html ? ' · trả về HTML' : ''} · ${bytes.toLocaleString('vi-VN')} byte${file.truncated ? ' (bị cắt)' : ''}.`
  add(
    'robots-file',
    !file || absent ? 'unknown' : valid ? 'pass' : 'warn',
    'Định dạng và kích thước robots.txt',
    `${info} Kiểm tra nhóm User-agent, UTF-8 và mốc 500 KiB.`,
    'Nếu cần chỉ dẫn thu thập, dùng văn bản UTF-8 tại /robots.txt, mỗi nhóm bắt đầu bằng User-agent.',
  )
  const usable = !unknown && (absent || (recognizable && !excessiveRules(source)))
  const rules = usable ? robotsParser(new URL('/robots.txt', url).href, absent ? '' : source) : null
  const blocked = rules?.isAllowed(url.href, 'Googlebot') === false
  const line = blocked ? rules.getMatchingLineNumber(url.href, 'Googlebot') : null
  const unavailable = `${info} Chưa thể kết luận quyền truy cập.`
  add(
    'robots-google',
    !usable ? 'unknown' : blocked ? 'fail' : 'pass',
    blocked ? 'robots.txt chặn Googlebot' : 'Quyền truy cập của Googlebot',
    !usable
      ? unavailable
      : blocked
        ? `Dòng ${line}: ${clip(source.split(/\r\n?|\n/)[line - 1])}`
        : absent
          ? `HTTP ${file.status}: mặc định không chặn.`
          : `Không có quy tắc chặn Googlebot tại ${clip(url.pathname)}.`,
    'Đối chiếu nhóm Googlebot và nhóm * với đường dẫn này; thu hẹp Disallow nếu muốn Google thu thập.',
  )
  const denied = searchBots.filter((bot) => rules?.isAllowed(url.href, bot) === false)
  ai(
    'robots-ai',
    !usable ? 'unknown' : denied.length ? 'warn' : 'pass',
    'Quyền truy cập của bot tìm kiếm AI',
    !usable
      ? unavailable
      : denied.length
        ? `Bị chặn: ${denied.join(', ')}.`
        : `${absent ? 'Không có robots.txt; ' : ''}không chặn ${searchBots.join(', ')}.`,
    'Đối chiếu chính sách xuất bản trước khi mở quyền truy cập cho từng bot tìm kiếm.',
  )
}

function sitemap(add, file) {
  const title = 'Sơ đồ trang XML'
  const fix = 'Kiểm tra urlset hoặc sitemapindex, thẻ loc tuyệt đối, tối đa 50.000 mục và 50 MB mỗi tệp.'
  const source = file?.text ?? ''
  const size = new TextEncoder().encode(source).byteLength
  if (!file || file.status !== 200) {
    add(
      'sitemap',
      !file ? 'unknown' : 'warn',
      title,
      file ? `HTTP ${file.status} tại ${clip(file.url)}.` : 'Chưa nhận được sơ đồ trang.',
      'Khai báo Sitemap trong robots.txt hoặc gửi URL sitemap chính xác qua Search Console.',
    )
    return
  }
  if (size > 50 * 1024 * 1024) {
    add('sitemap', 'fail', title, 'Tệp đã giải nén vượt 50 MB.', fix)
    return
  }
  if (file.truncated || size > 5 * 1024 * 1024) {
    add(
      'sitemap',
      'unknown',
      title,
      `Chỉ kiểm tra được một phần tệp (${size.toLocaleString('vi-VN')} byte).`,
      'Xác thực toàn bộ sitemap trong Search Console trước khi kết luận.',
    )
    return
  }
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(source) || looksHtml(file)) {
    add(
      'sitemap',
      'fail',
      title,
      'Tệp chứa HTML hoặc khai báo DTD không được hỗ trợ.',
      'Trả về sitemap XML thuần UTF-8, không có DTD.',
    )
    return
  }
  let items
  let index = false
  try {
    if (XMLValidator.validate(source) === true) {
      const parser = new XMLParser({ processEntities: false, parseTagValue: false, maxNestedTags: 32 })
      const doc = parser.parse(source)
      index = !!doc.sitemapindex
      const entries = index ? doc.sitemapindex.sitemap : doc.urlset?.url
      if (entries) items = [entries].flat()
    }
  } catch {
    // Invalid or excessively nested XML is not interpreted as a URL list.
  }
  if (!items?.length) {
    add('sitemap', 'fail', title, 'XML không hợp lệ hoặc không có mục url/sitemap.', fix)
    return
  }
  const invalid = items.filter(
    (x) => typeof x.loc !== 'string' || x.loc.length >= 2048 || !httpUrl(x.loc),
  ).length
  const dates = items.filter((x) => x.lastmod !== undefined)
  const errors = dates.filter((x) => !validLastmod(x.lastmod)).length
  add(
    'sitemap',
    items.length > 50_000 || invalid ? 'fail' : 'pass',
    title,
    `${index ? 'sitemapindex' : 'urlset'} · ${items.length} mục · ${invalid} loc lỗi · ${size.toLocaleString('vi-VN')} byte.`,
    fix,
  )
  add(
    'sitemap-lastmod',
    !dates.length ? 'unknown' : errors ? 'warn' : 'pass',
    'Ngày lastmod trong sitemap',
    dates.length
      ? `${errors}/${dates.length} ngày sai định dạng hoặc trong tương lai.`
      : 'Sitemap không dùng lastmod (không bắt buộc).',
    'Nếu có dữ liệu chính xác, ghi ngày thay đổi nội dung gần nhất theo định dạng W3C.',
  )
}

// The header may contain bot-specific directives; do not mistake a Bing-only
// noindex for a Google restriction, or a max-snippet value for a bot name.
function googleHeader(header) {
  let applicable = true
  const result = []
  for (const item of (header ?? '').split(',')) {
    const match = item.trim().match(/^([\w*-]+)\s*:\s*(.*)$/)
    if (match && !/^(?:max-|unavailable_after)/i.test(match[1])) {
      applicable = /^(?:googlebot|\*)$/i.test(match[1])
      if (applicable) result.push(match[2])
    } else if (applicable) result.push(item)
  }
  return result.join(', ')
}

function indexing(add, { url, raw, snapshots }) {
  const directives = unique([
    googleHeader(raw.headers['x-robots-tag']),
    ...snapshots.flatMap((p) => p.directives),
  ])
  const noindex = directives.some((value) => /(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i.test(value))
  const restricted = directives.some((value) => /\bnosnippet\b|\bmax-snippet\s*:\s*0\b/i.test(value))
  const summary = directives.map((d) => clip(d, 90)).join(' · ')
  add(
    'indexability',
    noindex ? 'fail' : 'pass',
    noindex ? 'Chỉ thị noindex ngăn lập chỉ mục' : 'Không phát hiện noindex',
    summary || 'Không có chỉ thị giới hạn trong meta robots, googlebot hoặc X-Robots-Tag.',
    'Nếu URL cần xuất hiện trong tìm kiếm, bỏ noindex hoặc none trong HTML và tiêu đề HTTP.',
  )
  add(
    'snippet',
    restricted ? 'warn' : 'pass',
    'Quyền hiển thị đoạn trích',
    restricted ? summary : 'Không phát hiện nosnippet hoặc max-snippet:0.',
    'Gỡ giới hạn đoạn trích nếu không chủ đích ẩn phần mô tả trong kết quả tìm kiếm.',
  )
  const header = [
    ...(raw.headers.link ?? '').matchAll(/<([^>]+)>\s*;[^,]*?\brel\s*=\s*["']?canonical\b/gi),
  ].map((m) => m[1])
  const canonicals = snapshots.flatMap((p) =>
    p.canonicals.map((value) => httpUrl(value, p.base)?.href ?? '(không hợp lệ)'),
  )
  const targets = unique([
    ...canonicals,
    ...header.map((value) => httpUrl(value, url)?.href ?? '(không hợp lệ)'),
  ])
  const mismatch = targets.some((target) => target !== url.href)
  const multiple = snapshots.some((p) => p.canonicals.length > 1) || header.length > 1
  add(
    'canonical',
    mismatch ? 'fail' : !targets.length || multiple ? 'warn' : 'pass',
    mismatch
      ? 'Canonical không khớp URL đích'
      : !targets.length
        ? 'Chưa khai báo canonical'
        : 'Canonical tự tham chiếu',
    targets.length
      ? `${multiple ? 'Nhiều khai báo. ' : ''}${clip(targets.join(' · '))} · URL đích: ${clip(url.href)}`
      : 'Không thấy rel="canonical" trong head hoặc HTTP Link.',
    'Xác nhận URL ưu tiên. Nếu đây là trang chính, dùng một canonical tuyệt đối trùng URL cuối, kể cả dấu gạch chéo.',
  )
  return targets[0] ?? ''
}

function hreflang(add, { page, url }) {
  const alternatives = page.$('head link[rel~="alternate" i][hreflang]').toArray()
  let self = false
  const codes = new Set()
  let invalid = 0
  for (const el of alternatives) {
    const code = el.attribs.hreflang.trim().toLowerCase()
    const href = httpUrl(el.attribs.href)
    let valid = code === 'x-default'
    if (!valid && /^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?$/.test(code)) {
      try {
        valid = !!new Intl.Locale(code)
      } catch {
        valid = false
      }
    }
    if (!valid || codes.has(code) || !href) invalid++
    if (href?.href === url.href) self = true
    codes.add(code)
  }
  add(
    'hreflang',
    !alternatives.length ? 'unknown' : invalid || !self ? 'warn' : 'pass',
    'Hreflang cho trang đa vùng',
    !alternatives.length
      ? 'Không có hreflang trong HTML; có thể không áp dụng.'
      : `${alternatives.length} khai báo, ${invalid} lỗi cú pháp hoặc trùng, ${self ? 'có' : 'thiếu'} URL hiện tại. Chưa kiểm tra liên kết trả về.`,
    'Nếu có nhiều bản địa hoá, dùng mã ngôn ngữ–vùng, URL tuyệt đối, tự tham chiếu và liên kết hai chiều.',
    'review',
  )
}

export function crawl(add, ai, context) {
  robots(add, ai, context)
  const canonical = indexing(add, context)
  hreflang(add, context)
  sitemap(add, context.files.sitemap)
  return canonical
}
