import {
  Activity,
  TextSearch,
  Globe,
  BadgeCheck,
  Braces,
  Bot,
  ShieldCheck,
  Network,
  CircleCheck,
  CircleX,
  TriangleAlert,
  CircleDashed,
} from 'lucide-react'
import Papa from 'papaparse'
import { keywordCSV } from '../shared/queries.js'

export const pillars = [
  ['Hạ tầng & hiệu năng', Activity],
  ['Nội dung & On-page', TextSearch],
  ['Thu thập & lập chỉ mục', Globe],
  ['Độ tin cậy (E-E-A-T)', BadgeCheck],
  ['Schema & mạng xã hội', Braces],
  ['Khả năng hiển thị AI', Bot],
  ['Quyền riêng tư & WCAG', ShieldCheck],
  ['Tín hiệu ngoài trang', Network],
]
export const methods = { auto: 'Tự động', review: 'Bán tự động', manual: 'Cần kiểm tra thủ công' }
export const statusInfo = {
  fail: ['Lỗi', CircleX, 0],
  warn: ['Cảnh báo', TriangleAlert, 1],
  pass: ['Đạt', CircleCheck, 2],
  unknown: ['Chưa đo', CircleDashed, 3],
}
export function dateTime(iso) {
  return new Date(iso).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
export const format = (v, digits = 1) =>
  v == null ? '—' : Number(v).toLocaleString('vi-VN', { maximumFractionDigits: digits })
export const sourceLabels = { example: 'Báo cáo mẫu', html: 'Tệp HTML', url: 'Quét URL' }
export function download(data, filename, type = 'text/csv;charset=utf-8') {
  const blob = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = blob
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(blob), 60000)
}
export function exportReport(report, kind) {
  const name = `ranklens-${new URL(report.url).hostname}-${report.source}-${report.time.slice(0, 10)}`
  if (kind === 'keywords') return download(keywordCSV(report.groups, report.url), `${name}-keywords-us.csv`)
  if (kind === 'json') return download(JSON.stringify(report, null, 2), `${name}.json`, 'application/json')
  if (kind === 'print') return window.print()
  const data = report.checks.map((c) => [
    report.url,
    report.time,
    sourceLabels[report.source],
    report.score,
    report.gates.join(' | '),
    pillars[c.pillar][0],
    report.pillars[c.pillar].weight,
    report.pillars[c.pillar].score,
    statusInfo[c.status][0],
    c.title,
    c.evidence,
    c.fix,
    methods[c.method],
  ])
  const fields = [
    'URL',
    'Thời điểm',
    'Nguồn',
    'Điểm SEO',
    'Giới hạn điểm',
    'Nhóm',
    'Trọng số',
    'Điểm nhóm',
    'Kết quả',
    'Kiểm tra',
    'Bằng chứng',
    'Đề xuất',
    'Phương pháp',
  ]
  download(
    '\uFEFF' +
      Papa.unparse({ fields, data }, { escapeFormulae: /^[\s\p{Cf}\p{Cc}]*[=+@\-＝＋＠－]|^[\t\r]/u }),
    `${name}-seo.csv`,
  )
}
