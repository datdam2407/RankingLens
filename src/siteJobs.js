import { apiFetch } from './api.js'
import { runBatches } from '../shared/sitemapBatches.js'
import HtmlWorker from './html.worker.js?worker&inline'
import { targetUrl } from '../shared/compare.js'

// Handle arbitrary stream boundaries, including split UTF-8 characters.
export async function remoteScan(url, limit, inspect, signal, emit) {
  if (location.protocol === 'file:')
    throw new Error(
      'Bản ngoại tuyến chỉ đọc tệp. Hãy chọn Nhập XML / HTML hoặc chạy máy chủ RankLens để quét web.',
    )
  let response
  try {
    response = await apiFetch('/api/site-scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: targetUrl(url), limit, inspect }),
      signal,
    })
  } catch {
    throw new Error('Không kết nối được máy chủ. Kiểm tra URL hoặc nhập tệp XML / HTML.')
  }
  if (response.headers.get('content-type')?.includes('application/json')) {
    const plan = await response.json()
    if (!response.ok || plan.mode !== 'batches')
      throw new Error(plan.error || 'Không nhận được kế hoạch quét từ Netlify.')
    const send = async (payload) => {
      const res = await apiFetch('/api/site-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify(payload),
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Không nhận được dữ liệu cho lô này.')
      return result
    }
    return runBatches({ plan, send, signal, emit })
  }
  if (!response.ok || !response.body) throw new Error('Không nhận được luồng kết quả từ máy chủ.')
  const stream = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let partial = '',
    done = false
  try {
    while (!done) {
      const chunk = await stream.read()
      if (chunk.done) break
      const lines = (partial + chunk.value).split('\n')
      partial = lines.pop()
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event.type === 'error') throw new Error(event.error)
        if (event.type === 'done') done = true
        emit(event)
      }
    }
    if (!done) throw new Error('Kết nối bị ngắt. Báo cáo đang hiển thị chỉ gồm những trang đã nhận.')
  } finally {
    await stream.cancel().catch(() => {})
  }
}

// Only worker messages, no fetch. Parse raw text without rendering any uploaded markup.
function parseFile(worker, data, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    function finish(error, result) {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      worker.onerror = worker.onmessage = null
      if (error) reject(error)
      else resolve(result)
    }
    const abort = () => finish(signal.reason)
    const timer = setTimeout(() => finish(new Error('Tệp vượt giới hạn xử lý. Lượt nhập đã dừng.')), 15000)
    signal.addEventListener('abort', abort, { once: true })
    worker.onmessage = (e) => finish(null, e.data)
    worker.onerror = () => finish(new Error('Không khởi động được bộ đọc tệp.'))
    worker.postMessage(data)
  })
}
function href(raw, origin) {
  try {
    const page = new URL(raw)
    if (page.origin !== origin || page.username || page.password) return null
    page.hash = ''
    return page.href
  } catch {
    return null
  }
}
export async function localScan(start, files, limit, signal, emit) {
  const origin = new URL(targetUrl(start)).origin
  const selected = Array.from(files)
  const maps = selected.filter((f) => /\.xml$/i.test(f.name))
  const pages = selected.filter((f) => /\.html?$/i.test(f.name))
  if (!maps.length && !pages.length) throw new Error('Chọn ít nhất một tệp XML hoặc HTML.')
  if (maps.length > 100 || pages.length > 1000 || selected.reduce((n, f) => n + f.size, 0) > 250 * 1024 ** 2)
    throw new Error('Giới hạn 100 XML, 1.000 HTML và 250 MiB mỗi lượt.')
  const worker = new HtmlWorker()
  const summary = { maps: 0, failures: 0, duplicates: 0, ignored: 0, omitted: 0, total: 0 }
  const included = new Map(),
    seen = new Set(),
    references = new Set()
  try {
    for (const f of maps) {
      signal.throwIfAborted()
      const doc =
        f.size <= 5 * 1024 ** 2
          ? await parseFile(worker, { html: await f.text(), kind: 'map' }, signal)
          : { error: 'XML vượt 5 MiB.' }
      if (doc.error) {
        summary.failures++
        emit({ type: 'map', url: f.name, error: doc.error })
        continue
      }
      summary.maps++
      emit({ type: 'map', url: f.name, kind: doc.index ? 'index' : 'pages', count: doc.items.length })
      for (const item of doc.items) {
        const url = href(item.loc, origin)
        if (!url) {
          summary.ignored++
          continue
        }
        if (doc.index) {
          references.add(new URL(url).pathname.split('/').pop())
          continue
        }
        if (seen.has(url)) {
          summary.duplicates++
          continue
        }
        if (seen.size >= 100000) throw new Error('Danh sách XML quá lớn. Hãy tách lô.')
        seen.add(url)
        if (included.size < limit) included.set(url, { url, lastmod: item.lastmod, map: f.name })
      }
    }
    for (const name of references) {
      if (!maps.some((f) => f.name === name)) {
        summary.failures++
        emit({ type: 'map', url: name, error: 'Chưa nhập tệp con. Bản cục bộ không tải liên kết.' })
      }
    }
    const hasListing = seen.size > 0
    if (!hasListing && !pages.length)
      throw new Error('Không tìm thấy URL khớp. Kiểm tra đúng giao thức, tên miền và các XML con.')
    summary.total = hasListing ? seen.size : pages.length
    summary.omitted = Math.max(0, summary.total - limit)
    emit({ type: 'plan', summary, count: Math.min(limit, summary.total) })
    let completed = 0
    const visited = new Set()
    for (const f of pages) {
      if (completed >= limit) break
      signal.throwIfAborted()
      const localUrl = new URL('/' + encodeURIComponent(f.name).replace(/^index\.html?$/i, ''), origin).href
      const result =
        f.size <= 3 * 1024 ** 2
          ? await parseFile(worker, { kind: 'site', url: localUrl, html: await f.text() }, signal)
          : { error: 'HTML vượt 3 MiB.' }
      const preferred = href(result.canonical, origin)
      const url = preferred || localUrl
      if (hasListing && !included.has(url)) {
        summary.ignored++
        continue
      }
      if (visited.has(url)) {
        summary.duplicates++
        continue
      }
      visited.add(url)
      // A same-origin canonical is the file's identity, not a redirect or mismatch.
      const parsed =
        preferred && preferred !== localUrl
          ? await parseFile(worker, { kind: 'site', url, html: await f.text() }, signal)
          : result
      emit({
        type: 'page',
        row: { ...included.get(url), ...parsed, url, local: true, inspection: { status: 'unknown' } },
        completed: ++completed,
      })
    }
    for (const [url, item] of included) {
      if (!visited.has(url))
        emit({
          type: 'page',
          row: { ...item, local: true, inspection: { status: 'unknown' }, unread: true },
          completed: ++completed,
        })
    }
    emit({ type: 'done', completed, summary, limited: summary.omitted > 0 })
  } finally {
    worker.terminate()
  }
}

export function sampleScan() {
  const root = 'https://garden.example/'
  const types = ['herbs', 'flowers', 'vegetables', 'trees']
  const plants = [
    'lavender',
    'basil',
    'rosemary',
    'thyme',
    'mint',
    'oregano',
    'sage',
    'chives',
    'parsley',
    'dill',
  ]
  const topics = [
    'soil',
    'watering',
    'pruning',
    'light',
    'winter care',
    'fertilizer',
    'harvest',
    'pests',
    'cuttings',
    'repotting',
  ]
  const maps = types.map((t) => ({ url: root + t + '.xml', kind: 'pages', count: 50 }))
  const pages = [],
    search = []
  for (let i = 0; i < 200; i++) {
    const n = Math.floor(i / 50),
      j = i % 50
    const term = plants[i % 10] + ' ' + topics[Math.floor(i / 10) % 10]
    const url = `${root}${types[n]}/${term.replaceAll(' ', '-')}/`
    const blocked = i % 13 === 0,
      excluded = blocked || i % 8 === 0
    const status = i % 9 === 0 ? 'unknown' : excluded ? 'excluded' : 'indexed'
    const h1 = term + (i < 100 ? ' guide' : ' tips')
    const position = 1 + ((i * 7) % 42),
      impressions = 180 + ((i * 877) % 3300),
      clicks = Math.floor(impressions / (position * 6))
    if (status === 'indexed')
      search.push({ query: term, page: url, position, impressions, clicks, ctr: clicks / impressions })
    pages.push({
      url,
      title: j % 11 === 0 ? 'Seasonal gardening · Garden' : h1 + ' · Garden',
      h1,
      description: i % 17 === 0 ? 'A guide to seasonal gardens.' : `Learn about ${h1}.`,
      map: maps[n].url,
      words: 280 + j * 18,
      score: blocked ? 35 : 62 + ((i * 13) % 37),
      http: 200,
      topics: [term, h1],
      primary: term,
      inspection: { status, coverage: 'Ví dụ giả lập, không liên quan tới dữ liệu Google.' },
      blockers: blocked ? ['indexability'] : [],
      canonical: url,
      strengths: ['URL chuẩn tự tham chiếu', 'Trang dùng HTTPS'],
      issues: blocked
        ? [{ title: 'Có noindex', fix: 'Kiểm tra chủ đích trước khi gỡ noindex.' }]
        : [{ title: 'Độ dài tiêu đề', fix: 'Kiểm tra tiêu đề trên di động.' }],
    })
  }
  return {
    source: 'Giả lập',
    maps: [{ url: root + 'sitemap.xml', kind: 'index', count: 4 }, ...maps],
    pages,
    search,
    summary: { maps: 5, total: 200 },
    count: 200,
    finished: true,
  }
}
