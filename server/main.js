import express from 'express'
import { createServer as createHttpServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { audit } from './audit.js'
import { AuditError, publicUrl } from './network.js'
import { rankedKeywords } from './metrics.js'
import { streamScan } from './streamScan.js'
import { loadPerformance, lookupSerp } from './performance.js'
import { researchKeywords } from './research.js'

const app = express()
app.disable('x-powered-by')
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  })
  next()
})
// Private keys can make both paid spend and non-public search analytics available.
// Never expose such an installation on a public interface, including via DNS aliasing.
const privateMode = [
  'GSC_ACCESS_TOKEN',
  'DATAFORSEO_AUTH',
  'WEB_RISK_API_KEY',
  'PSI_API_KEY',
  'CRUX_API_KEY',
].some((name) => Boolean(process.env[name]))
let active = 0
const bucket = new Map()
app.use(
  '/api',
  (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (
      req.method !== 'POST' ||
      !req.is('application/json') ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      return res.status(400).json({ error: 'Yêu cầu không hợp lệ.' })
    }
    if (privateMode) {
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      const host = req.headers.host || ''
      const origin = req.headers.origin
      if (
        !local ||
        !/^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/.test(host) ||
        (origin && !['http://' + host, 'https://' + host].includes(origin))
      ) {
        return res
          .status(403)
          .json({ error: 'Cài đặt có khóa riêng chỉ nhận API trực tiếp từ máy chủ nội bộ.' })
      }
    }
    const now = Date.now()
    for (const [key, entry] of bucket) if (entry.until <= now) bucket.delete(key)
    const entry = bucket.get(req.ip) || { until: now + 60000, n: 0 }
    if (active >= 3 || entry.n >= 12)
      return res
        .status(429)
        .json({ error: 'Quá nhiều lượt kiểm tra cùng lúc. Vui lòng thử lại sau một phút.' })
    entry.n++
    bucket.set(req.ip, entry)
    next()
  },
  express.json({ limit: '5mb', inflate: false }),
)
app.post('/api/site-scan', streamScan)
for (const [route, handler] of [
  ['keyword-research', researchKeywords],
  ['search-analytics', loadPerformance],
  ['serp', lookupSerp],
]) {
  app.post('/api/' + route, async (req, res) => {
    if (req.body?.confirm !== true)
      return res.status(422).json({ error: 'Cần xác nhận sử dụng nguồn dữ liệu.' })
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    active++
    try {
      const result = await handler(req.body, controller.signal)
      if (!res.destroyed) res.status(result.error ? 422 : 200).json(result)
    } catch {
      if (!res.destroyed)
        res
          .status(502)
          .json({ error: 'Không lấy được số liệu từ nhà cung cấp. Kiểm tra cấu hình và hạn mức.' })
    } finally {
      active--
      controller.abort()
    }
  })
}
app.post('/api/rankings', async (req, res) => {
  const { hostname, confirm } = req.body || {}
  if (confirm !== true || typeof hostname !== 'string' || !/^[a-z0-9.-]+$/.test(hostname))
    return res.status(400).json({ error: 'Cần xác nhận và cung cấp đúng một hostname công khai.' })
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  active++
  try {
    const result = await rankedKeywords(publicUrl(hostname).hostname, controller.signal)
    if (!res.destroyed) res.status(result.error ? 422 : 200).json(result)
  } catch (err) {
    if (!res.destroyed)
      res.status(502).json({
        error: err instanceof AuditError ? err.message : 'Không nhận được dữ liệu từ dịch vụ thứ hạng.',
      })
  } finally {
    active--
  }
})
app.post('/api/audit', async (req, res) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 41000)
  res.once('close', () => controller.abort())
  active++
  try {
    const report = await audit(req.body || {}, controller.signal)
    if (!controller.signal.aborted) res.json(report)
    else if (!res.destroyed)
      res.status(504).json({ error: 'Lượt kiểm tra đã hết thời gian chờ. Vui lòng thử lại.' })
  } catch (error) {
    if (res.destroyed) return
    const message =
      error instanceof AuditError
        ? error.message
        : /timeout|abort/i.test(error.name + error.code)
          ? 'Trang phản hồi quá lâu. Hãy kiểm tra lại URL hoặc thử sau.'
          : /ENOTFOUND|EAI_AGAIN/.test(error.code)
            ? 'Không tìm thấy tên miền. Hãy kiểm tra lại chính tả của URL.'
            : /CERT|TLS|SSL/.test(error.code)
              ? 'Không xác minh được chứng chỉ HTTPS của trang.'
              : 'Không thể đọc trang từ máy chủ kiểm tra. Hãy thử lại hoặc nhập tệp HTML của trang bạn quản lý.'
    if (!(error instanceof AuditError)) console.warn('Audit failed:', error.name, error.code || 'unknown')
    res.status(error instanceof AuditError ? 422 : 502).json({ error: message })
  } finally {
    active--
    clearTimeout(timer)
    controller.abort()
  }
})
app.use('/api', (_req, res) => res.status(404).json({ error: 'Không có chức năng này.' }))
app.use('/api', (err, _req, res, _next) =>
  res
    .status(err.status || 400)
    .json({ error: 'Dữ liệu không hợp lệ hoặc tệp vượt quá kích thước cho phép.' }),
)

const server = createHttpServer(app)
if (process.argv.includes('--production')) {
  app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))))
} else {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' })
  app.use(vite.middlewares)
}
const port = Number(process.env.PORT || 5173)
server.listen(port, privateMode ? '127.0.0.1' : undefined, () => console.log(`RankLens • port ${port}`))
