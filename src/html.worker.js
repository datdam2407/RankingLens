import { analyze } from '../server/analysis/index.js'
import { suggestKeywords } from '../shared/keywords.js'

import { summarizeReport, parseMap } from '../shared/siteReport.js'

// Parse text as data: never insert uploaded markup into the page, render it,
// execute scripts, or request any URL mentioned by the document.
self.onmessage = ({ data: { url, html, kind } }) => {
  try {
    const bytes = new TextEncoder().encode(html).byteLength
    if (kind === 'map') {
      if (bytes > 5 * 1024 * 1024) throw new Error('oversize')
      const { index, items } = parseMap(html)
      self.postMessage({
        index,
        items: items.map((item) => ({
          loc: typeof item?.loc === 'string' ? item.loc : null,
          lastmod: typeof item?.lastmod === 'string' ? item.lastmod.slice(0, 45) : '',
        })),
      })
      return
    }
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
    if (kind === 'site') {
      self.postMessage(summarizeReport({ ...report, text }, url))
      return
    }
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
    self.postMessage({
      error:
        kind === 'map'
          ? 'Sitemap XML không hợp lệ.'
          : 'Không phân tích được HTML. Vui lòng kiểm tra định dạng tài liệu.',
    })
  }
}
