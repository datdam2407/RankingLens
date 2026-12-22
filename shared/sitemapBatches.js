// Both the Node scanner and Netlify's shorter invocations use this coordinator.
// Only sitemap locations and compact SEO rows cross the network, never page HTML.
export const mapLimit = 100
export const mapBudget = 40 * 1024 ** 2
export const pageBudget = 250 * 1024 ** 2
export const batchSize = 8

export async function walkMaps({ roots, limit, read, emit, signal }) {
  const seen = new Set(),
    queued = new Set(),
    pages = []
  const summary = { maps: 0, failures: 0, ignored: 0, duplicates: 0, omitted: 0, total: 0, limited: false }
  let bytes = 0
  function addMap(url) {
    if (!url) {
      summary.ignored++
      return
    }
    if (queued.has(url)) return
    if (queued.size >= mapLimit) {
      summary.limited = true
      return
    }
    queued.add(url)
  }
  roots.forEach(addMap)
  for (const url of queued) {
    signal.throwIfAborted()
    if (bytes >= mapBudget) {
      summary.limited = true
      break
    }
    const file = await read(url)
    if (file.error) {
      summary.failures++
      emit({ type: 'map', url, error: file.error })
      continue
    }
    bytes += file.bytes
    if (bytes > mapBudget) {
      summary.limited = true
      break
    }
    summary.ignored += file.ignored
    summary.duplicates += file.duplicates
    summary.omitted += file.omitted
    if (file.limited) summary.limited = true
    for (const item of file.entries) {
      if (file.index) {
        addMap(item.url)
        continue
      }
      if (seen.has(item.url)) {
        summary.duplicates++
        continue
      }
      if (seen.size >= 100000) {
        summary.limited = true
        break
      }
      seen.add(item.url)
      if (pages.length >= limit) {
        summary.omitted++
        continue
      }
      pages.push({ ...item, map: url })
    }
    summary.maps++
    emit({ type: 'map', url, kind: file.index ? 'index' : 'pages', count: file.count })
  }
  summary.total = pages.length + summary.omitted
  return { summary, pages }
}

// Netlify requests have a fixed wall-clock budget. The browser owns only the
// progress cursor; each batch is validated by the server and is never retried.
export async function runBatches({ plan, send, signal, emit }) {
  const { url, roots, limit } = plan
  const { summary, pages } = await walkMaps({
    roots,
    limit,
    signal,
    emit,
    read: (map) => send({ phase: 'map', url, map }),
  })
  emit({ type: 'plan', summary, count: pages.length })
  if (!pages.length)
    throw new Error('Không có URL hợp lệ trong sitemap. Kiểm tra địa chỉ chuẩn, www, HTTPS và các lỗi XML.')
  let done = 0,
    bytes = 0,
    errors = 0,
    inspectionError = ''
  const deadline = Date.now() + 20 * 60 * 1000
  while (done < pages.length && bytes < pageBudget && Date.now() < deadline) {
    signal.throwIfAborted()
    const batch = pages.slice(done, done + batchSize)
    const response = await send({
      phase: 'pages',
      url,
      inspect: plan.inspect && !inspectionError,
      urls: batch.map((p) => p.url),
      budget: pageBudget - bytes,
    })
    const rows = new Map(response.rows.map((row) => [row.url, row]))
    if (!rows.size) throw new Error('Máy chủ không trả dữ liệu trang. Giữ lại phần đã đọc.')
    for (const item of batch) {
      const row = rows.get(item.url)
      if (!row) break
      if (row.error) errors++
      if (inspectionError) row.inspection = { status: 'unknown', error: inspectionError }
      emit({ type: 'page', row: { ...row, ...item }, completed: ++done })
    }
    if (!rows.has(batch[0].url)) throw new Error('Lô kiểm tra trả về sai URL.')
    if (response.inspectionError) inspectionError = response.inspectionError
    bytes += response.bytes
  }
  emit({ type: 'done', completed: done, errors, limited: done < pages.length })
}
