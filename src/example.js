import { scoreChecks } from '../server/analysis/score.js'
import { horoscopeHub } from '../shared/astrology.js'

// Completely fictional fixtures. No traffic snapshots, customer queries or remote URLs.
const sites = ['orbit.example', 'lunar.example', 'zenith.example']
const fixtures = [
  [0, 'http-status', 'Phản hồi HTTP 200', '200 OK', 'Kiểm tra phản hồi của URL.', 'ppp'],
  [0, 'https', 'Kết nối HTTPS', 'Trang sử dụng HTTPS.', 'Bật HTTPS.', 'ppp'],
  [0, 'compression', 'Nén phản hồi', 'Cấu hình nén HTML.', 'Bật Brotli hoặc gzip.', 'pwp'],
  [0, 'ttfb', 'Thời gian nhận byte đầu', 'TTFB mô phỏng.', 'Tối ưu bộ nhớ đệm máy chủ.', 'ppw'],
  [0, 'inp', 'INP thực địa', 'Không có dữ liệu CrUX.', 'Xem CrUX trên thiết bị di động.', 'uuu'],
  [1, 'title', 'Tiêu đề chính', 'Độ dài tiêu đề.', 'Đưa chủ đề chính lên đầu tiêu đề.', 'ppw'],
  [1, 'h1', 'Tiêu đề H1', 'Số thẻ H1 nổi bật.', 'Đặt H1 mô tả nội dung ngay trên bộ chọn cung.', 'fpp'],
  [
    1,
    'image-alt',
    'Thuộc tính alt của ảnh',
    'Ảnh có văn bản thay thế.',
    'Mô tả mục đích của ảnh nội dung; để alt rỗng cho ảnh trang trí.',
    'fpp',
  ],
  [1, 'content-depth', 'Nội dung chính', 'Độ sâu của nội dung.', 'Bổ sung ví dụ thực tế phù hợp.', 'ppw'],
  [1, 'headings', 'Phân cấp tiêu đề', 'Thứ tự tiêu đề phụ.', 'Dùng H2, H3 theo trình tự nội dung.', 'ppp'],
  [
    2,
    'canonical',
    'Canonical tự tham chiếu',
    'URL chuẩn khớp với trang.',
    'Đặt canonical về đúng URL.',
    'ppp',
  ],
  [
    2,
    'indexability',
    'Chỉ thị lập chỉ mục',
    'Không có noindex trong ví dụ này.',
    'Kiểm tra meta robots.',
    'ppp',
  ],
  [2, 'sitemap', 'Sơ đồ trang XML', 'Tệp XML của website.', 'Kiểm tra URL trong sitemap.', 'pwp'],
  [
    3,
    'author',
    'Hồ sơ tác giả',
    'Thông tin người biên soạn.',
    'Thêm tên và liên kết đến hồ sơ có thể kiểm chứng.',
    'wwp',
  ],
  [3, 'dates', 'Ngày xuất bản', 'Ngày xuất bản và cập nhật.', 'Đồng bộ ngày trên DOM và schema.', 'ppp'],
  [
    4,
    'json-ld',
    'Dữ liệu có cấu trúc',
    'Loại schema trên trang.',
    'Đánh dấu WebSite khi phù hợp với nội dung hiển thị.',
    'wpp',
  ],
  [
    4,
    'open-graph',
    'Thẻ Open Graph',
    'Các trường tiêu đề, ảnh và URL.',
    'Đặt og:url khớp canonical và dùng ảnh HTTPS.',
    'fpw',
  ],
  [4, 'x-card', 'Thẻ chia sẻ X', 'Kiểu thẻ chia sẻ.', 'Khai báo twitter:card trong phần head.', 'wpp'],
  [
    5,
    'answer-first',
    'Trả lời ở đầu trang',
    'Khả năng trích xuất câu trả lời.',
    'Đặt phần trả lời trực tiếp dưới tiêu đề.',
    'pwp',
  ],
  [
    5,
    'landmarks',
    'Vùng nội dung chính',
    'Cấu trúc landmark.',
    'Dùng thẻ main bao quanh nội dung duy nhất.',
    'wpp',
  ],
  [5, 'raw-coverage', 'Đối chiếu HTML và DOM', 'Không có bản render.', 'Chạy kiểm tra DOM.', 'uuu'],
  [
    6,
    'privacy',
    'Chính sách quyền riêng tư',
    'Liên kết đến chính sách.',
    'Bổ sung chính sách phù hợp.',
    'ppp',
  ],
  [
    6,
    'opt-out',
    'Tùy chọn quyền riêng tư',
    'Liên kết lựa chọn riêng tư.',
    'Kiểm tra các lựa chọn phù hợp với quảng cáo.',
    'pwp',
  ],
  [6, 'axe', 'Kiểm tra WCAG', 'Chưa có báo cáo axe-core.', 'Kiểm tra với axe-core.', 'uuu'],
  [7, 'entity', 'Thực thể thương hiệu', 'Hồ sơ thương hiệu.', 'Liên kết các hồ sơ chính thức.', 'ppw'],
  [7, 'gsc', 'Chỉ mục Search Console', 'Chưa xác nhận chỉ mục.', 'Kiểm tra URL Inspection.', 'uuu'],
]

function fixture(site, i) {
  const url = `https://${site}/`
  const checks = fixtures.map(([pillar, id, title, evidence, fix, flags]) => {
    const status = { p: 'pass', w: 'warn', f: 'fail', u: 'unknown' }[flags[i]]
    if (id === 'h1' && status === 'fail') title = 'Thiếu thẻ tiêu đề H1'
    if (id === 'image-alt' && status === 'fail') title = '7 hình ảnh thiếu thuộc tính alt'
    if (id === 'open-graph' && status === 'fail') title = 'Thiếu thông tin Open Graph'
    return {
      pillar,
      id,
      status,
      title,
      evidence: 'Ví dụ giả lập · ' + evidence,
      fix: status === 'pass' ? '' : fix,
      method: status === 'unknown' ? 'manual' : 'auto',
    }
  })
  return {
    ...scoreChecks(checks),
    checks,
    url,
    requestedUrl: url,
    source: 'example',
    time: '2026-01-01T00:00:00Z',
    meta: {
      title: `Daily Horoscope & Zodiac Signs | ${site}`,
      description: 'Explore all twelve zodiac signs and find your daily reading.',
      canonical: url,
      h1: i ? ['Daily Horoscope'] : [],
      headings: ['H2 · Zodiac Signs', 'H2 · Birth Chart'],
      words: [540, 680, 420][i],
      internal: 22,
      external: 3,
      images: 12,
      missingAlt: i ? 0 : 7,
      schema: i ? ['WebSite'] : [],
      lang: 'en',
      rawWords: [540, 680, 420][i],
      renderedWords: null,
    },
    transport: { status: 200 },
    metrics: {},
    states: {},
    samples: {},
    resources: {},
    queries: [],
    groups: horoscopeHub(),
  }
}
export const example = fixture(sites[0], 0)

export function demoSites() {
  const series = [
    [
      ['daily horoscope', 120, 2100, 8],
      ['zodiac signs', 95, 970, 2],
      ['moon sign', 15, 270, 12],
    ],
    [
      ['daily horoscope', 310, 2800, 2],
      ['zodiac signs', 22, 630, 10],
      ['free birth chart', 205, 1740, 3],
    ],
    [
      ['daily horoscope', 48, 1560, 16],
      ['moon sign', 191, 2090, 3],
      ['love compatibility', 138, 1870, 5],
    ],
  ]
  return sites.map((site, i) => {
    const report = fixture(site, i)
    const queries = series[i].map(([query, clicks, impressions, position]) => ({
      query,
      clicks,
      impressions,
      position,
      ctr: clicks / impressions,
      volume: null,
    }))
    return { url: report.url, report, queries, sourceLabel: 'Giả lập • US', demo: true }
  })
}
