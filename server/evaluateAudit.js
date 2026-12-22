import { analyze } from './analysis/index.js'
import { suggestKeywords, enrichKeywords } from '../shared/keywords.js'

export function evaluateAudit(workerData) {
  const { text, ...report } = analyze(workerData)
  const { url, raw, queries } = workerData
  const groups =
    raw.status != null && raw.status !== 200 ? [] : suggestKeywords({ url, ...report.meta, text })
  report.groups = queries.length ? enrichKeywords(groups, queries) : groups
  return report
}
