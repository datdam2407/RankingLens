import { timingSafeEqual } from 'node:crypto'
import { AuditError, createSession, publicUrl } from './network.js'
import { collectAudit } from './collectAudit.js'
import { evaluateAudit } from './evaluateAudit.js'
import { siteBatch } from './siteScan.js'
import { owns } from './metrics.js'
import { loadPerformance } from './performance.js'

const headers = {
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
}
function reply(data, status = 200) {
  const result = JSON.stringify(data)
  if (Buffer.byteLength(result) > 5 * 1024 * 1024)
    return Response.json(
      { error: 'Báo cáo quá lớn cho Netlify. Hãy nhập CSV theo từng kỳ trong trình duyệt.' },
      { headers, status: 413 },
    )
  return new Response(result, {
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
    status,
  })
}
const fail = (error, status) => reply({ error }, status)
function authorized(request, password) {
  if (!password) return true
  const a = Buffer.from(request.headers.get('x-ranklens-access') || '')
  const b = Buffer.from(encodeURIComponent(password))
  return a.length === b.length && timingSafeEqual(a, b)
}
function errorText(err) {
  if (err instanceof AuditError) return err.message
  if (/timeout|abort/i.test(err.name + err.code))
    return 'Trang phản hồi quá lâu. Đã dừng trước giới hạn thời gian Netlify.'
  if (/ENOTFOUND|EAI_AGAIN/.test(err.code))
    return 'Không phân giải được tên miền. Kiểm tra lại địa chỉ website.'
  if (/CERT|TLS|SSL/.test(err.code)) return 'Không xác minh được chứng chỉ HTTPS của trang.'
  return 'Không đọc được trang từ Netlify. Trang có thể hạn chế máy chủ bên ngoài. Hãy kiểm tra HTML của trang bạn quản lý.'
}

// No user-controlled service endpoints, access tokens or imported HTML/CSV.
// Optional Google data cannot be exposed by an unprotected deployment.
export async function handleNetlify(request, _context, dependencies = {}) {
  const { pathname, origin } = new URL(request.url)
  const password = process.env.RANKLENS_PASSWORD || ''
  if (request.method === 'GET' && pathname === '/api/health')
    return reply({
      app: 'RankLens',
      runtime: 'netlify',
      version: 2,
      private: Boolean(password),
      mode: 'html',
    })
  if (request.method !== 'POST') return fail('API cần phương thức POST.', 405)
  const caller = request.headers.get('origin')
  if ((caller && caller !== origin) || request.headers.get('sec-fetch-site') === 'cross-site')
    return fail('Chỉ chấp nhận yêu cầu từ chính ứng dụng RankLens.', 403)
  if (!authorized(request, password)) return fail('Nhập mật khẩu riêng của RankLens để tiếp tục.', 401)
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return fail('Chỉ chấp nhận JSON.', 415)
  if (Number(request.headers.get('content-length')) > 65536) return fail('Yêu cầu vượt giới hạn.', 413)
  let body
  try {
    const text = await request.text()
    if (text.length > 65536) return fail('Yêu cầu vượt giới hạn.', 413)
    body = JSON.parse(text)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TypeError()
  } catch {
    return fail('Yêu cầu JSON không hợp lệ.', 400)
  }
  const abort = new AbortController()
  const signal = AbortSignal.any([abort.signal, request.signal, AbortSignal.timeout(47000)])
  try {
    const gsc = Boolean(
      password &&
      process.env.ENABLE_GSC_REPORTS === 'true' &&
      process.env.GSC_ACCESS_TOKEN &&
      process.env.GSC_PROPERTY,
    )
    if (pathname === '/api/search-analytics') {
      if (!gsc)
        return fail(
          'Chưa kết nối Search Console riêng trên Netlify. Bạn có thể nhập CSV miễn phí trong trình duyệt.',
          422,
        )
      const report = await loadPerformance({ confirm: body.confirm === true }, signal)
      return reply(report, report.error ? 422 : 200)
    }
    if (!['/api/audit', '/api/site-scan'].includes(pathname)) return fail('Không tìm thấy chức năng.', 404)
    const url = publicUrl(body.url).href
    const sessionFactory = dependencies.sessionFactory ?? createSession
    if (pathname === '/api/site-scan') {
      const result = await siteBatch(body, signal, {
        session: sessionFactory(signal),
        gap: dependencies.gap,
        inspectionAllowed: gsc && owns(process.env.GSC_PROPERTY, url),
      })
      return reply(result)
    }
    if (Object.keys(body).some((key) => !['url', 'comparison'].includes(key)))
      return fail('Chỉ gửi URL công khai để kiểm tra.', 400)
    const report = await collectAudit({ url, comparison: body.comparison === true }, signal, {
      evaluate: evaluateAudit,
      sessionFactory,
      includeMetrics: Boolean(password),
    })
    return reply({ ...report, runtime: 'netlify' })
  } catch (err) {
    return fail(errorText(err), err instanceof AuditError ? 422 : 502)
  } finally {
    abort.abort()
  }
}
