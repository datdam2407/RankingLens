import { load } from 'cheerio'
import { getDomain } from 'tldts'

export const clean = (value) =>
  String(value ?? '')
    .replace(/\s+/gu, ' ')
    .trim()
export const clip = (value, size = 180) => {
  const text = clean(value)
  return text.length > size ? `${text.slice(0, size)}…` : text
}
export const words = (text) => text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) ?? []
export const unique = (values) => [...new Set(values.filter(Boolean))]
export const looksHtml = (file) =>
  /<(?:!doctype\s+html|html|head|body|title|div|h1)\b/i.test(file?.text?.slice(0, 2000))

// Compare token frequencies as well as length: two unrelated pages can contain
// the same number of words. Bound the token table for very large documents.
export function textCoverage(candidate, reference) {
  if (!candidate || !reference?.count) return null
  if (candidate.text === reference.text) return 1
  const sample = (text) => words(text.slice(0, 120_000).normalize('NFC').toLowerCase())
  const counts = new Map()
  for (const token of sample(candidate.text)) counts.set(token, (counts.get(token) ?? 0) + 1)
  const expected = sample(reference.text)
  let matched = 0
  for (const token of expected) {
    const available = counts.get(token)
    if (available) {
      counts.set(token, available - 1)
      matched++
    }
  }
  return Math.min(candidate.count / reference.count, expected.length ? matched / expected.length : 1)
}

export function httpUrl(value, base) {
  if (!value?.trim() || !URL.canParse(value, base)) return null
  const url = new URL(value, base)
  return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null
}

// Include text boundaries between blocks while preserving inline markup (e.g. co<em>de</em>).
const block =
  /^(?:p|div|li|a|time|h[1-6]|article|section|td|th|br|hr|pre|blockquote|dt|dd|figcaption|address|summary)$/
function mainText(root) {
  const stack = [root]
  const result = []
  while (stack.length) {
    const node = stack.pop()
    if (node === ' ') result.push(' ')
    else if (node?.type === 'text') result.push(node.data)
    else if (node?.children && !['nav', 'footer', 'aside'].includes(node.name)) {
      if (node.name === 'header' && node.parent?.name === 'body') continue
      if (block.test(node.name)) {
        result.push(' ')
        stack.push(' ')
      }
      for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i])
    }
  }
  return clean(result.join(''))
}

function schemaData($) {
  const nodes = []
  const types = new Set()
  const scripts = $('script[type="application/ld+json" i]')
  let invalid = 0
  let ids = 0
  let graph = false
  for (const tag of scripts) {
    let data
    try {
      data = JSON.parse($(tag).text().trim())
    } catch {
      invalid++
      continue
    }
    const pending = [data]
    while (pending.length) {
      const item = pending.pop()
      if (!item || typeof item !== 'object') continue
      if (Array.isArray(item['@graph'])) graph = true
      if (typeof item['@id'] === 'string' && item['@id'].trim()) ids++
      if (item['@type']) {
        nodes.push(item)
        for (const value of [item['@type']].flat()) {
          if (typeof value === 'string') types.add(clip(value.replace(/^https?:\/\/schema\.org\//i, ''), 80))
        }
      }
      for (const [key, value] of Object.entries(item)) {
        if (key !== '@context' && value && typeof value === 'object') pending.push(value)
      }
    }
  }
  const jsonTypes = types.size
  for (const tag of $('[itemscope][itemtype]')) {
    for (const match of tag.attribs.itemtype.matchAll(/https?:\/\/schema\.org\/([\w-]+)/gi))
      types.add(match[1])
  }
  return { scripts: scripts.length, invalid, nodes, types: [...types], graph, ids, jsonTypes }
}

function linksOf($, url, base) {
  const domain = (host) => getDomain(host, { allowPrivateDomains: true }) ?? host
  const site = domain(url.hostname)
  const links = []
  let broken = 0
  let internal = 0
  for (const element of $('a')) {
    const value = element.attribs.href?.trim() ?? ''
    if (/^(?:#[^\s]+|mailto:|tel:|sms:)/i.test(value)) continue
    const href = httpUrl(value, base)
    if (!href || value === '#') {
      if (!element.attribs.name) broken++
      continue
    }
    const local = href.hostname === url.hostname || domain(href.hostname) === site
    if (local) internal++
    const anchor = $(element)
    links.push({
      local,
      href: href.href,
      label: `${clip(anchor.text() || anchor.attr('aria-label'))} ${href.pathname}`,
      footer: anchor.closest('footer, [role="contentinfo"]').length > 0,
      main: anchor.closest('nav, header, footer, aside, [role="contentinfo"]').length === 0,
    })
  }
  return { internal, external: links.length - internal, links, broken }
}

/** Parse each supplied snapshot independently. No resources or scripts are loaded. */
export function readPage(html, url, compact = false) {
  const $ = load(html)
  const base = httpUrl($('base[href]').first().attr('href'), url) ?? url
  const meta = (name) =>
    clean($(`meta[name="${name}" i], meta[property="${name}" i]`).first().attr('content'))
  const title = clean($('head title').first().text())
  const description = meta('description')
  const lang = clean($('html').attr('lang'))
  const directives = $('meta[name="robots" i],meta[name="googlebot" i]')
    .toArray()
    .map((el) => el.attribs.content ?? '')
  const canonicals = $('head link[rel~="canonical" i]')
    .toArray()
    .map((el) => el.attribs.href?.trim() ?? '')
  const schema = schemaData($)
  const scripts = $('script:not([type="application/ld+json" i])')
    .toArray()
    .map((el) => `${el.attribs.src ?? ''} ${el.children[0]?.data ?? ''}`)
    .join('\n')
  $('script,style,template,noscript,svg,[hidden],[aria-hidden="true" i]').remove()
  for (const el of $('[style]')) {
    if (/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(el.attribs.style)) $(el).remove()
  }
  const main = $('main, [role="main"]').first()[0] ?? $('article:only-of-type').first()[0] ?? $('body')[0]
  const text = mainText(main)
  const headings = $('h1,h2,h3,h4,h5,h6')
    .toArray()
    .map((el) => ({
      level: Number(el.name[1]),
      text: clip($(el).text()),
      footer: $(el).closest('footer, [role="contentinfo"]').length > 0,
    }))
  const h1 = headings.filter((h) => h.level === 1 && h.text).map((h) => h.text)
  const trackers = [
    ['AdSense', /adsbygoogle|pagead2\.googlesyndication\.com/i],
    ['Google Analytics', /google-analytics\.com|googletagmanager\.com\/gtag|gtag\(\s*['"]config/i],
    ['Meta Pixel', /connect\.facebook\.net\/[^\s]+\/fbevents\.js|fbq\(\s*['"]init/i],
    ['DoubleClick', /doubleclick\.net/i],
  ]
    .filter(([, pattern]) => pattern.test(scripts))
    .map(([label]) => label)
  const webMcp =
    /navigator\.modelContext\b|\.registerTool\s*\(/.test(scripts) ||
    $('form[toolname][tooldescription]').length > 0
  const page = {
    title,
    description,
    lang,
    h1,
    headings,
    schema,
    text,
    count: words(text).length,
    base,
    directives,
    canonicals,
    trackers,
    webMcp,
  }
  if (compact) return page
  const images = $('img')
    .toArray()
    .map((el) => el.attribs)
  const missingAlt = images.filter((img) => img.alt === undefined).length
  return { ...page, $, meta, main: $(main), images, missingAlt, ...linksOf($, url, base) }
}
