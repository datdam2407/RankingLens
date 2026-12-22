import { clip, looksHtml, unique } from './page.js'

const policyPages = [
  ['Privacy', /privacy(?:[- /_]policy|[- /_]notice)?|bảo mật|quyền riêng tư|bao-mat|rieng-tu/i],
  ['Terms', /terms|điều khoản|dieu-khoan/i],
  ['Disclaimer', /disclaimer|miễn trừ|mien-tru/i],
  ['About', /\babout\b|giới thiệu|gioi-thieu/i],
  ['Contact', /contact|liên hệ|lien-he/i],
  ['Accessibility', /accessibility|khả năng truy cập|trợ năng|tro-nang/i],
]
const optout = /do[- ]not[- ]sell|opt[- ]?out|privacy[- ]choices|không bán|từ chối chia sẻ/i

function policies(add, page, trackers) {
  const footer = page.links.filter((link) => link.footer)
  const missing = policyPages
    .filter(([, re]) => !footer.some((link) => re.test(link.label)))
    .map(([label]) => label)
  add(
    'footer',
    missing.length ? 'warn' : 'pass',
    'Trang thông tin ở chân trang',
    missing.length
      ? `Chưa thấy: ${missing.join(', ')}.`
      : 'Có liên kết đến cả 6 nhóm thông tin. Chưa kiểm tra nội dung từng trang.',
    'Xác minh các liên kết cần thiết cho mô hình hoạt động và khu vực phục vụ.',
    'review',
  )
  const privacy = page.links.find((link) => policyPages[0][1].test(link.label) && !optout.test(link.label))
  const choice = page.links.find((link) => optout.test(link.label))
  const signals = trackers.length
    ? `Dấu hiệu: ${trackers.join(', ')}.`
    : 'Chưa nhận diện mã quảng cáo hoặc theo dõi trong script.'
  add(
    'privacy',
    privacy ? 'pass' : trackers.length ? 'fail' : 'unknown',
    'Liên kết chính sách quyền riêng tư',
    privacy ? clip(privacy.href) : `Chưa thấy liên kết Privacy Policy. ${signals}`,
    'Nếu thu thập dữ liệu, rà soát chính sách quyền riêng tư theo khu vực và hiển thị liên kết dễ tìm.',
    'review',
  )
  add(
    'opt-out',
    choice ? 'pass' : trackers.length ? 'fail' : 'unknown',
    'Tùy chọn từ chối bán hoặc chia sẻ dữ liệu',
    choice ? clip(choice.href) : `Chưa thấy liên kết “Do Not Sell or Share”. ${signals}`,
    'Nếu phục vụ người dùng Mỹ, xác định nghĩa vụ áp dụng và kiểm thử lựa chọn từ chối chia sẻ dữ liệu.',
    'review',
  )
}

function advertising(add, { files, desktop, desktopPage, gpcPage }, trackers) {
  const cmp = desktop?.cmp
  const signals = cmp && [cmp.gpp && 'GPP', cmp.tcf && 'TCF', cmp.consent && 'Consent Mode'].filter(Boolean)
  add(
    'consent',
    !cmp ? 'unknown' : signals.length ? 'pass' : trackers.length ? 'warn' : 'unknown',
    'Dấu hiệu công cụ quản lý đồng ý',
    !cmp
      ? 'Chưa có dữ liệu trình duyệt.'
      : `${signals.length ? `Phát hiện ${signals.join(', ')}` : 'Chưa thấy GPP, TCF hoặc Consent Mode'}. Chưa xác minh phiên bản và trạng thái đồng ý.`,
    'Kiểm thử CMP, GPP và Consent Mode v2 theo từng khu vực, cả trước và sau khi từ chối.',
    'review',
  )
  const ready = desktopPage && gpcPage
  const retained = ready ? desktopPage.trackers.filter((t) => gpcPage.trackers.includes(t)) : []
  add(
    'gpc',
    retained.length ? 'warn' : 'unknown',
    'Phản hồi Sec-GPC: 1',
    !ready
      ? 'Cần hai phiên tải, có và không có tín hiệu GPC.'
      : `Dấu hiệu theo dõi: ${desktopPage.trackers.length} trước, ${gpcPage.trackers.length} sau. Script có mặt không chứng minh dữ liệu được gửi.`,
    'So sánh yêu cầu mạng và trạng thái đồng ý ở hai phiên trước khi kết luận phản hồi GPC.',
    'review',
  )
  const ads = files.ads
  const applicable = trackers.includes('AdSense') || trackers.includes('DoubleClick')
  const records =
    ads?.status === 200 && !looksHtml(ads)
      ? ads.text
          .split(/\r?\n/)
          .filter((line) =>
            /^\s*[\w.-]+\.[a-z]{2,}\s*,\s*[^,#\s]+\s*,\s*(?:DIRECT|RESELLER)\s*(?:,|#|$)/i.test(line),
          ).length
      : 0
  add(
    'ads-txt',
    !ads || ads.truncated
      ? 'unknown'
      : records
        ? 'pass'
        : applicable || ads.status === 200
          ? 'warn'
          : 'unknown',
    'Khai báo ads.txt',
    ads
      ? `HTTP ${ads.status} · ${records} dòng có dạng DIRECT hoặc RESELLER. Chưa đối chiếu mã nhà xuất bản.`
      : 'Chưa kiểm tra được tệp ads.txt.',
    'Nếu bán quảng cáo, đối chiếu mã nhà xuất bản và danh sách đối tác được ủy quyền trong ads.txt.',
    'review',
  )
}

function accessibility(add, { desktop, mobile }) {
  const reports = [desktop?.axe, mobile?.axe].filter(Array.isArray)
  const issues = reports.flat().filter((x) => x.impact === 'critical' || x.impact === 'serious')
  const count = (impact) =>
    issues.filter((x) => x.impact === impact).reduce((sum, issue) => sum + issue.count, 0)
  const critical = count('critical')
  const serious = count('serious')
  const first = issues.find((i) => i.impact === 'critical') ?? issues[0]
  const summary = first ? ` Ví dụ ${clip(first.id, 60)}: ${clip(first.example, 90)}.` : ''
  add(
    'axe',
    !reports.length ? 'unknown' : critical ? 'fail' : serious ? 'warn' : 'pass',
    'axe-core · WCAG 2.2 AA',
    reports.length
      ? `${reports.length} lần quét · ${critical} Critical · ${serious} Serious.${summary} Không thay thế đánh giá thủ công.`
      : 'Chưa có kết quả kiểm tra tự động.',
    first
      ? `Sửa quy tắc ${first.id} và quét lại. ${first.helpUrl ?? ''}`
      : 'Chạy axe-core và thử bằng bàn phím, trình đọc màn hình, phóng to và thay đổi độ tương phản.',
  )
}

export function privacy(add, context) {
  const trackers = unique(context.snapshots.flatMap((p) => p.trackers))
  policies(add, context.page, trackers)
  advertising(add, context, trackers)
  accessibility(add, context)
  add(
    'can-spam',
    'unknown',
    'Địa chỉ gửi thư và hủy đăng ký',
    'Không kiểm tra được email tiếp thị từ HTML trang.',
    'Nếu gửi email thương mại tại Mỹ, rà soát địa chỉ thực và quy trình hủy đăng ký theo CAN-SPAM.',
    'manual',
  )
  add(
    'ftc',
    'unknown',
    'Công bố tài trợ và miễn trừ',
    'Cần xác định thị trường, quan hệ tài trợ và lĩnh vực hoạt động.',
    'Đối chiếu hướng dẫn FTC và yêu cầu chuyên ngành với chuyên gia pháp lý trước khi công bố.',
    'manual',
  )
}
