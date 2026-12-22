import { Worker } from 'node:worker_threads'
import { publicUrl } from './network.js'
import { owns } from './metrics.js'

let busy = false
export async function streamScan(req, res) {
  if (busy)
    return res
      .status(429)
      .json({ error: 'Có lượt quét sitemap đang chạy trên máy chủ. Hãy thử lại khi lượt đó kết thúc.' })
  const { url, limit, inspect } = req.body ?? {}
  let target
  try {
    target = publicUrl(url)
  } catch {
    return res.status(400).json({ error: 'Hãy nhập URL công khai của website hoặc của sitemap XML.' })
  }
  if (
    inspect === true &&
    (process.env.ENABLE_GSC_REPORTS !== 'true' ||
      !process.env.GSC_ACCESS_TOKEN ||
      !owns(process.env.GSC_PROPERTY, target.href))
  ) {
    return res
      .status(422)
      .json({
        error:
          'Chưa bật URL Inspection hoặc URL không thuộc tài sản GSC đã cấu hình. Bỏ chọn xác minh để chỉ quét HTML.',
      })
  }
  busy = true
  let worker, timer
  try {
    worker = new Worker(new URL('./siteWorker.js', import.meta.url), {
      workerData: { url: target.href, limit, inspect: inspect === true },
      resourceLimits: { maxOldGenerationSizeMb: 384, maxYoungGenerationSizeMb: 40 },
    })
    res.set({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'X-Accel-Buffering': 'no',
      'Cache-Control': 'no-store, no-transform',
    })
    res.flushHeaders()
    await new Promise((resolve) => {
      let finished = false
      const finish = (error) => {
        if (finished) return
        finished = true
        if (!res.destroyed) {
          if (error) res.write(JSON.stringify({ type: 'error', error }) + '\n')
          res.end()
        }
        resolve()
      }
      timer = setTimeout(() => finish('Đã hết 20 phút quét. Bảng giữ các trang đã đọc.'), 20 * 60 * 1000)
      res.once('close', () => finish())
      worker.on('message', (event) => {
        if (finished || res.destroyed) return
        res.write(JSON.stringify(event) + '\n')
        if (event.type === 'done' || event.type === 'error') finish()
      })
      worker.once('error', () => finish('Worker đạt giới hạn xử lý; kết quả có thể chưa đầy đủ.'))
      worker.once('exit', () => finish('Tiến trình kiểm tra đã dừng trước khi hoàn tất.'))
    })
  } finally {
    clearTimeout(timer)
    if (worker) await worker.terminate().catch(() => {})
    busy = false
  }
}
