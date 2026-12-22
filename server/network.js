import dns from 'node:dns/promises'
import net from 'node:net'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'
import * as zlib from 'node:zlib'
import ipaddr from 'ipaddr.js'
import { Client, buildConnector } from 'undici'
import iconv from 'iconv-lite'
import robotsParser from 'robots-parser'
import { excessiveRules } from './analysis/crawl.js'

export class AuditError extends Error {}
export class ChallengeError extends AuditError {}
const invalid = () =>
  new AuditError(
    'Hãy nhập URL công khai dùng HTTP hoặc HTTPS, không kèm thông tin đăng nhập hay cổng tùy chỉnh.',
  )
export const KB = 1024,
  MB = KB * KB
const agent = 'RankLens/1.0 (SEO audit)'

// All outbound traffic, including every redirect and render resource, uses this policy.
export function publicUrl(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > 2048 || /[\s\\]/.test(input.trim()))
    throw invalid()
  let url
  try {
    url = new URL(/^https?:\/\//i.test(input.trim()) ? input : 'https://' + input.trim())
  } catch {
    throw invalid()
  }
  const hostname = url.hostname.toLowerCase()
  if (
    !/^https?:$/.test(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    net.isIP(hostname) ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(hostname) ||
    /\.(internal|localhost|local|lan|home|arpa|test|invalid|onion|corp|example)$/.test(hostname) ||
    /^(?!https?:\/\/)[a-z]+:/i.test(input.trim())
  )
    throw invalid()
  url.hash = ''
  return url
}

export function isPublicIP(address) {
  const ip = ipaddr.process(address)
  // Allow native global IPv6 unicast only; no mapped/tunneled/private addresses.
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3))
}

function resolvePublic(hostname, options, done) {
  dns
    .lookup(hostname, { all: true, verbatim: false })
    .then((records) => {
      if (!records.length || !records.every((r) => isPublicIP(r.address))) throw invalid()
      const target = records.find((r) => r.family === 4) || records[0]
      // Pass the validated IP to the actual socket; don't resolve the name a second time.
      if (options.all) done(null, [target])
      else done(null, target.address, target.family)
    })
    .catch(done)
}

const decompressors = {
  gzip: zlib.createGunzip,
  br: zlib.createBrotliDecompress,
  deflate: zlib.createInflate,
  zstd: zlib.createZstdDecompress,
}
export async function readBounded(source, encoding, limit) {
  const chunks = []
  let bytes = 0
  const sink = new Writable({
    write(chunk, _, next) {
      if (bytes < limit) chunks.push(chunk.subarray(0, limit - bytes))
      bytes += chunk.byteLength
      next(bytes > limit ? new Error('limit') : null)
    },
  })
  const decode = Object.hasOwn(decompressors, encoding) && decompressors[encoding]
  if (encoding && encoding !== 'identity' && !decode)
    throw new AuditError('Không hỗ trợ định dạng nén của trang này.')
  try {
    if (decode) await pipeline(source, decode(), sink)
    else await pipeline(source, sink)
  } catch (err) {
    if (bytes <= limit) throw err
  }
  return { buffer: Buffer.concat(chunks), truncated: bytes > limit }
}

export function decodeText(buffer, type) {
  const charset = type.match(/charset=["']?([\w-]+)/i)?.[1]
  return charset && iconv.encodingExists(charset) ? iconv.decode(buffer, charset) : buffer.toString('utf8')
}

async function request(url, { limit, gpc = false, mobile = false, signal }) {
  const start = performance.now()
  const connector = buildConnector({ allowH2: true, lookup: resolvePublic, timeout: 6000 })
  const info = {}
  const client = new Client(url.origin, {
    allowH2: true,
    headersTimeout: 8000,
    bodyTimeout: 6000,
    maxResponseSize: 12 * MB,
    connect(opts, done) {
      connector(opts, (error, socket) => {
        if (error) return done(error, null)
        info.protocol = socket.alpnProtocol === 'h2' ? 'HTTP/2' : 'HTTP/1.1'
        if (socket.encrypted) {
          const cert = socket.getPeerCertificate()
          info.tls = {
            version: socket.getProtocol(),
            validFrom: new Date(cert.valid_from).toISOString(),
            validTo: new Date(cert.valid_to).toISOString(),
          }
        }
        done(null, socket)
      })
    },
  })
  try {
    const {
      statusCode: status,
      headers: fields,
      body,
    } = await client.request({
      method: 'GET',
      path: url.pathname + url.search,
      signal,
      headers: {
        'user-agent': agent + (mobile ? ' Mobile' : ''),
        'accept-language': 'en-US,en;q=0.8',
        accept: '*/*',
        'accept-encoding': zlib.createZstdDecompress ? 'br, gzip, deflate, zstd' : 'br, gzip, deflate',
        ...(gpc ? { 'sec-gpc': '1' } : {}),
      },
    })
    const ttfb = Math.round(performance.now() - start)
    const headers = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, String(value)]))
    // Reconstructed field sizes, not HTTP/2's compressed wire representation.
    const headerSize = Object.entries(headers).reduce(
      (n, [k, v]) => n + Buffer.byteLength(`${k}: ${v}\r\n`),
      2,
    )
    const { buffer, truncated } = await readBounded(body, headers['content-encoding'], limit)
    const type = headers['content-type'] || ''
    return {
      status,
      url: url.href,
      type,
      headers,
      ttfb,
      buffer,
      truncated,
      bytes: buffer.length + headerSize,
      ...info,
    }
  } finally {
    await client.destroy()
  }
}

export function challenge(response) {
  return (
    response.headers['cf-mitigated'] === 'challenge' ||
    /(?:<title[^>]*>\s*(?:just a moment|verify (?:that )?you are human|access denied|attention required|captcha|security check)|\/cdn-cgi\/challenge-platform\/[^\s]*orchestrate|<form[^>]*id=["']challenge-form)/i.test(
      response.buffer.subarray(0, 64000).toString(),
    )
  )
}

export function createSession(signal) {
  const robots = new Map()
  const policy = (url) => {
    if (!robots.has(url.origin)) {
      const path = new URL('/robots.txt', url)
      robots.set(
        url.origin,
        get(path, { isRobots: true, limit: 500 * KB, timeout: 8000 }).then((response) => {
          const { status, text } = response
          if (status === 429 || status >= 500)
            throw new AuditError('Máy chủ tạm thời không cung cấp robots.txt. Hãy thử lại sau.')
          if (status === 200 && excessiveRules(text))
            throw new AuditError('Tệp robots.txt vượt giới hạn xử lý. Không thể xác nhận quyền thu thập.')
          const rules = robotsParser(path.href, status === 200 ? text : '')
          return { rules, response }
        }),
      )
    }
    return robots.get(url.origin)
  }
  async function get(
    input,
    {
      limit = 3 * MB,
      timeout = 13000,
      isRobots = false,
      gpc = false,
      mobile = false,
      originOnly = null,
      assets = false,
    } = {},
  ) {
    const redirects = []
    const deadline = AbortSignal.any([AbortSignal.timeout(timeout), signal])
    let url = publicUrl(String(input))
    for (;;) {
      if (originOnly && url.origin !== originOnly) throw invalid()
      if (!isRobots) {
        const { rules } = await policy(url)
        if (rules.isAllowed(url.href, 'RankLens') === false)
          throw new AuditError(
            'robots.txt không cho phép RankLens đọc đường dẫn này. Bạn có thể kiểm tra mã HTML do bạn quản lý.',
          )
      }
      deadline.throwIfAborted()
      const res = await request(url, { limit, signal: deadline, gpc, mobile })
      if (challenge(res))
        throw new ChallengeError(
          'Trang yêu cầu xác minh người truy cập. RankLens đã dừng kiểm tra và không vượt qua bước xác minh.',
        )
      if (![301, 302, 303, 307, 308].includes(res.status) || !res.headers.location) {
        if (!assets) res.text = decodeText(res.buffer, res.type)
        return { ...res, redirects }
      }
      redirects.push(url.href)
      if (redirects.length > (isRobots ? 5 : 6))
        throw new AuditError('Chuỗi chuyển hướng quá dài. Hãy nhập URL đích trực tiếp.')
      url = publicUrl(new URL(res.headers.location, url).href)
      if (redirects.includes(url.href))
        throw new AuditError('Phát hiện vòng lặp chuyển hướng. Hãy sửa đường dẫn rồi thử lại.')
    }
  }
  return { get, policy }
}
