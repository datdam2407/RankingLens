import { parentPort, workerData } from 'node:worker_threads'
import { scanWebsite } from './siteScan.js'
import { AuditError } from './network.js'

const controller = new AbortController()
const send = (event) => parentPort.postMessage(event)
try {
  await scanWebsite(workerData, controller.signal, send)
} catch (error) {
  send({
    type: 'error',
    error:
      error instanceof AuditError
        ? error.message
        : 'Không thể đọc website. Kiểm tra lại tên miền, chứng chỉ và quyền truy cập.',
  })
} finally {
  controller.abort()
}
