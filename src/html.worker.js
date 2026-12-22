import { analyze } from '../server/analysis/index.js'
import { suggestKeywords } from '../shared/keywords.js'

// Parse text as data: never insert uploaded markup into the page, render it,
// execute scripts, or request any URL mentioned by the document.
self.onmessage = ({ data: { url, html } }) => {
  try {
    const bytes = new TextEncoder().encode(html).byteLength
    if (
      bytes > 3 * 1024 * 1024 ||
      !/<(?:!doctype\s+html|html|body|head|h1|title|article|main)\b/i.test(html)
    ) {
      self.postMessage({ error: 'Hãy chọn tài liệu HTML hợp lệ, tối đa 3 MiB.' })
      return
    }
    const { text, ...report } = analyze({
      url,
      requestedUrl: url,
      raw: { html, headers: {}, status: null, bytes, truncated: false },
    })
    const groups = suggestKeywords({ url, ...report.meta, text })
    self.postMessage({
      ...report,
      url,
      requestedUrl: url,
      groups,
      source: 'html',
      time: new Date().toISOString(),
      transport: { bytes },
      resources: {},
      samples: {},
      metrics: {},
      states: {},
      queries: [],
    })
  } catch {
    self.postMessage({ error: 'Không phân tích được HTML. Vui lòng kiểm tra định dạng tài liệu.' })
  }
}
