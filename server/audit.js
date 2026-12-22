import { Worker } from 'node:worker_threads'
import { createSession, MB, KB, publicUrl, AuditError } from './network.js'
import { renderViews } from './render.js'
import { metricsFor, searchVolumes } from './metrics.js'

const roots = {
  sitemap: ['/sitemap.xml', 5 * MB],
  llms: ['/llms.txt', 512 * KB],
  ads: ['/ads.txt', 256 * KB],
  security: ['/.well-known/security.txt', 128 * KB],
}
function fileData({ url, text, type, status, truncated }) {
  return { url, text, type, status, truncated }
}
async function rootFiles(session, url) {
  const { response, rules } = await session.policy(url)
  const files = { robots: fileData(response) }
  await Promise.all(
    Object.entries(roots).map(async ([key, [path, limit]]) => {
      try {
        const read = (source) => session.get(source, { limit, timeout: 5500, originOnly: url.origin })
        let file = await read(new URL(path, url))
        if (key === 'sitemap' && file.status === 404) {
          const listed = rules
            .getSitemaps()
            .find((link) => link.startsWith(url.origin + '/') && link !== file.url && /\.xml$/i.test(link))
          if (listed) file = await read(listed)
        }
        files[key] = fileData(file)
      } catch {
        files[key] = null
      }
    }),
  )
  return files
}

// Keep expensive HTML parsing off the event loop and bound its memory and CPU.
function analyzeIsolated(payload, signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.js', import.meta.url), {
      workerData: payload,
      resourceLimits: { maxOldGenerationSizeMb: 320, maxYoungGenerationSizeMb: 32 },
    })
    const stop = () => worker.terminate()
    signal.addEventListener('abort', stop, { once: true })
    const timer = setTimeout(stop, 11000)
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      reject(
        new AuditError('Tài liệu quá phức tạp để phân tích trong giới hạn hiện tại. Hãy thử HTML rút gọn.'),
      )
    })
  })
}

export async function audit({ url: input, html, comparison = false }, signal) {
  const requestedUrl = publicUrl(input).href
  const upload = html !== undefined
  let raw,
    views = {},
    files = {},
    providers = { metrics: {}, states: {}, queries: [] }
  if (upload) {
    if (
      typeof html !== 'string' ||
      !/<(?:!doctype\s+html|html|body|head|h1|title|article|main)\b/i.test(html) ||
      Buffer.byteLength(html) > 3 * MB
    ) {
      throw new AuditError('Chọn tài liệu HTML hợp lệ, kích thước tối đa 3 MiB.')
    }
    raw = {
      url: requestedUrl,
      html,
      bytes: Buffer.byteLength(html),
      headers: {},
      status: null,
      redirects: [],
      truncated: false,
    }
  } else {
    const session = createSession(signal)
    const page = await session.get(requestedUrl)
    if ([401, 403, 407, 429, 451].includes(page.status)) {
      throw new AuditError(`Trang từ chối truy cập (HTTP ${page.status}). Không thể chấm điểm qua URL này.`)
    }
    if (page.status === 200 && !/(?:text\/html|application\/xhtml\+xml)/i.test(page.type)) {
      throw new AuditError(
        'URL không trả về trang HTML. Hãy dùng liên kết đến trang, không phải tệp PDF, ảnh hoặc dữ liệu JSON.',
      )
    }
    raw = {
      url: page.url,
      status: page.status,
      html: page.text,
      headers: page.headers,
      protocol: page.protocol,
      tls: page.tls,
      ttfb: page.ttfb,
      bytes: page.bytes,
      redirects: page.redirects,
      truncated: page.truncated,
    }
    if (raw.status === 200) {
      const target = new URL(page.url)
      ;[views, files, providers] = await Promise.all([
        renderViews(page, session, signal).catch(() => ({})),
        rootFiles(session, target),
        comparison ? providers : metricsFor(page.url, signal),
      ])
    }
  }
  const { url } = raw
  const { metrics, states, queries } = providers
  const report = await analyzeIsolated({ url, requestedUrl, raw, files, ...views, metrics, queries }, signal)
  if (!comparison && !upload && raw.status === 200) states.volume = await searchVolumes(report.groups, signal)
  const transport = {
    status: raw.status,
    redirects: raw.redirects,
    bytes: raw.bytes,
    truncated: raw.truncated,
    ttfb: raw.ttfb,
    protocol: raw.protocol,
    tls: raw.tls,
    encoding: raw.headers['content-encoding'],
    robots: raw.headers['x-robots-tag'],
  }
  const samples = Object.fromEntries(
    ['desktop', 'mobile', 'gpc'].map((name) => {
      const view = views[name]
      return [
        name,
        view
          ? {
              axe: view.axe,
              titlePx: view.titlePx,
              descriptionPx: view.descriptionPx,
              cmp: view.cmp,
              jsErrors: view.jsErrors,
            }
          : null,
      ]
    }),
  )
  const resources = Object.fromEntries(
    Object.entries(files).map(([key, file]) => [
      key,
      file && { status: file.status, url: file.url, type: file.type, truncated: file.truncated },
    ]),
  )
  return {
    ...report,
    url,
    requestedUrl,
    time: new Date().toISOString(),
    source: upload ? 'html' : 'url',
    transport,
    resources,
    samples,
    metrics,
    states,
    queries,
    blocked: views.blocked,
  }
}
