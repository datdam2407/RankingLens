import { Worker } from 'node:worker_threads'
import { AuditError } from './network.js'
import { renderViews } from './render.js'
import { collectAudit } from './collectAudit.js'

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

export function audit(input, signal) {
  return collectAudit(input, signal, { render: renderViews, evaluate: analyzeIsolated })
}
