import { parentPort, workerData } from 'node:worker_threads'
import { evaluateAudit } from './evaluateAudit.js'

parentPort.postMessage(evaluateAudit(workerData))
