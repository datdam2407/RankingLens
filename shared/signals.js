import { queryKey } from './queries.js'

// Preserve names, model numbers and short technical terms (e.g. C++, 3D, AI).
// Use stemming only to compare themes, never to manufacture a metric match.
const stop = new Set(
  `a an and are at as be by can could did do does for from get had has have how i if in is it its may me my of on or our out should that the their there these they this to us was we what when where which who why will with would you your best top free new online today guide guides tips`.split(
    ' ',
  ),
)
const navigation =
  /^(?:main |site |primary |quick |more |mobile |footer |open |close |skip to (?:main )?)?(?:home(?:page)?|navigation|content|menu|search|about(?: us)?|contact(?: us)?|support|help(?: center)?|company|resources|blog|news|links|services?|features?|products?|categories|tags|articles|shop(?: now)?|sign (?:up|in|out)|log ?(?:in|out)|register|my account|subscribe|newsletter|follow us|share|cart|checkout|back|next|previous|close|learn more|read more|view all|read next|see all|show more|pricing|plans?|more|start here|get started|welcome|index|default|en|en us|us|usa)$/
const generic =
  /^(?:(?:see|show|view|explore|find|learn|load|browse|discover|shop) (?:all|more|less|everything)|browse by category|go to (?:home|content)|return to top|back to top|add to (?:bag|cart)|free shipping|more like this|site map|sitemap|search results|popular searches|useful links|customer service|all (?:stories|products|categories|articles)|trending(?: now)?|what's new|accept|decline|recommended for you|start (?:a |your )?(?:free )?trial|a better way to .*)$/
const boilerplate =
  /\b(?:privacy policy|terms (?:of|and)|all rights reserved|cookie(?:s)? (?:preferences?|policy|consent|settings?|notice)|accept (?:all|cookies)|skip (?:to|navigation)|copyright|table of contents|related (?:articles|posts|stories|products|searches)|you (?:may|might) also|latest (?:articles|posts|news)|join (?:our|the)|subscribe (?:to|now)|sign (?:up|in) (?:to|for|now)|read more|click here|follow us|download (?:our|the) app|access denied|page not found|enable javascript|verify you are human|just a moment|error 404)\b/
const standalone =
  /^(?:frequently asked questions|faqs?|questions(?: and answers)?|introduction|summary|overview|reviews?|benefits|examples?|pros and cons|alternatives?|what you need|ingredients|instructions|step \d+|directions|how (?:it|this) works|why (?:us|choose us)|conclusion|final thoughts|testimonials|customer reviews|details|specifications|key takeaways|comments?|references?|author|by [\w.]+ [\w.]+)$/
const variants = {
  colour: 'color',
  colours: 'colors',
  favourite: 'favorite',
  favourites: 'favorites',
  travelling: 'traveling',
  traveller: 'traveler',
  travellers: 'travelers',
  centre: 'center',
  centres: 'centers',
  neighbourhood: 'neighborhood',
  organisation: 'organization',
  organise: 'organize',
  customised: 'customized',
  personalised: 'personalized',
  jewellery: 'jewelry',
}

export function words(phrase) {
  const tokens = queryKey(phrase).match(/[\p{L}\d+#]+/gu) ?? []
  return new Set(
    tokens
      .filter((t) => !stop.has(t) && !/^\d+$/.test(t))
      .map((token) => (token.length > 3 ? token.replace(/ies$/, 'y').replace(/([^siu])s$/, '$1') : token)),
  )
}

export function overlap(a, b) {
  let n = 0
  for (const w of a) if (b.has(w)) n++
  return n
}

function pageAddress(raw) {
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`)
    const host = url.hostname.replace(/^www\./, '')
    const parts = host.split('.')
    const brand = parts.at(/^(co|com|net|org)$/.test(parts.at(-2)) ? -3 : -2) ?? ''
    const path = url.pathname
      .split('/')
      .filter(Boolean)
      .map((part) => {
        try {
          return decodeURIComponent(part)
        } catch {
          return ''
        }
      })
      .map((part) =>
        part
          .replace(/\.(?:s?html?|aspx?|php\d*|jsp|do|cgi|cfm|pdf|xml)$/i, '')
          .replace(/[-_+]+/g, ' ')
          .trim(),
      )
      .filter(
        (part) =>
          !/^(?:home|index|default|main|[a-z]{2}(?: [a-z]{2})?|[0-9]+|[a-f\d]{12,}|articles?|blogs?|tags?|posts?|pages?|products?|categories|collections?)$/i.test(
            part,
          ),
      )
    return { host, brand, slug: path.at(-1) || '', parentSlug: path.at(-2) || '', path: url.pathname }
  } catch {
    return { host: '', brand: '', slug: '', parentSlug: '', path: '' }
  }
}

export function phrase(value) {
  const raw = queryKey(value)
  if (generic.test(raw) || navigation.test(raw)) return ''
  const cleaned = raw
    .replace(/\b(?:https?:\/\/|www\.)\S+|\b\S+\.(?:com|org|net|aspx?|s?html?|php|io|co|gov|edu)\b/gi, '')
    .replace(/&amp;|&/g, ' and ')
    .replace(/\b(?:nbsp|quot|apos);/g, ' ')
    .replace(/[^\p{L}\p{N}\s'+#-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:step \d+ |\d{1,2} (?=(?:best|top) )|welcome to (?:the )?|(?:discover|browse|explore|shop|buy|find|learn about|read about|learn more about|check out) (?:the |our |your )?)/,
      '',
    )
    .replace(
      /^(?:what (?:is|are)|who is|everything (?:you need )?to know about|(?:a |the )?(?:(?:complete|ultimate|beginner's|essential) )?guide to) (?:the |an? )?/,
      '',
    )
    .replace(/ (?:explained|for sale online|learn more|read more|20\d\d|\d{5,})$/, '')
    .replace(/\b[a-z]+\b/g, (t) => (Object.hasOwn(variants, t) ? variants[t] : t))
    .trim()
  if (!cleaned || navigation.test(cleaned) || boilerplate.test(cleaned) || standalone.test(cleaned)) return ''
  if (
    !/[\p{L}]/u.test(cleaned) ||
    cleaned.length > 95 ||
    cleaned.split(' ').length > 12 ||
    !words(cleaned).size
  )
    return ''
  if (
    /^(?:and|to|for|we|i|you|our|this|it|they|please|here|these|there|with|your) | (?:with|how|for|in|and|or|the|your|to|a|of)$/.test(
      cleaned,
    )
  )
    return ''
  return cleaned
}

function pieces(value) {
  return String(value ?? '')
    .split(/\s*(?:[|•·–—;\n!?]|\s-\s|:\s|\.\s)\s*/)
    .map(phrase)
    .filter(Boolean)
}

// Use short noun phrases from prose instead of turning an entire sentence
// such as “Cold brew coffee is easy to make” into a keyword. A phrase that
// recurs across clauses can also rescue pages with generic titles.
function copyTerms(input) {
  const clauses = String(input ?? '')
    .slice(0, 24000)
    .split(/[.!?;\n]/)
    .slice(0, 120)
  const counts = new Map()
  const nouns = []
  for (const clause of clauses) {
    const raw = queryKey(clause)
    if (!raw || boilerplate.test(raw) || navigation.test(raw) || generic.test(raw)) continue
    const noun = raw
      .replace(/^.*?\b(?:offers?|provides?|specializes? in|shop for) /, '')
      .replace(/^(?:our|the|your|try our|learn how to) /, (match) =>
        match === 'learn how to ' ? 'how to ' : '',
      )
      .split(
        /,| (?:is|are|was|were|has|have|can|will|with our|using|helps?|includes?|makes?|allows?|works?|gives?|comes?|that|which|so|at|from) /,
      )[0]
    if (noun.split(' ').length <= 8) nouns.push(noun)
    const tokens = raw.match(/[a-z0-9'+#]+/g) ?? []
    const seen = new Set()
    for (let i = 0; i < tokens.length; i++) {
      for (let n = 2; n <= 4 && i + n <= tokens.length; n++) {
        const run = tokens.slice(i, i + n)
        if (run.some((t) => stop.has(t) || navigation.test(t))) break
        seen.add(run.join(' '))
      }
    }
    for (const key of seen) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const recurring = [...counts]
    .filter(([, count]) => count >= 2)
    .sort(([a, na], [b, nb]) => nb - na || b.length - a.length)
    .slice(0, 6)
    .map(([key]) => key)
  return { nouns, recurring }
}

// Prefer a short phrase attested in several strong locations over a long
// title tag or a frequent word in a navigation bar. Only use body-only
// phrases when there is no more reliable source or they recur in the copy.
export function signals({ url = '', title = '', h1 = [], headings = [], description = '', text = '' }) {
  const address = pageAddress(url)
  const names = [h1]
    .flat()
    .map((s) => s?.text ?? s)
    .filter((s) => typeof s === 'string')
  const subheads = [headings]
    .flat()
    .map((s) => s?.text ?? s)
    .filter((s) => typeof s === 'string')
    .slice(0, 80)
  const head = queryKey([address.slug, ...names, title].join(' '))
  const body = queryKey(String(text ?? '').slice(0, 24000))
  const meta = queryKey([description, ...subheads, body].join(' '))
  const sources = new Map()
  function add(value, weight, source) {
    pieces(value).forEach((p, i) => {
      const brand = p.replace(/[\s-]/g, '') === address.brand.replaceAll('-', '')
      if (brand && ['title', 'copy', 'description'].includes(source)) return
      if (!sources.has(p)) sources.set(p, { term: p, tokens: words(p), weight: 0, locations: new Set() })
      const entry = sources.get(p)
      entry.locations.add(source)
      entry.weight = Math.max(entry.weight, weight - i * 3)
    })
  }
  names.forEach((t) => add(t, 65, 'h1'))
  add(title, 62, 'title')
  add(address.slug, 56, 'slug')
  add(address.parentSlug, 16, 'parent')
  subheads.forEach((t) => add(t, 36, 'heading'))
  const copy = copyTerms(text)
  copyTerms(description).nouns.forEach((t) => add(t, 30, 'description'))
  copy.nouns.forEach((t) => add(t, 9, 'copy'))
  copy.recurring.forEach((t) => add(t, 26, 'recurring'))
  const titleTerms = words(head)
  const pathTerms = words(address.slug)
  for (const candidate of sources.values()) {
    const { term, tokens, locations, weight } = candidate
    const count = term.split(' ').length
    const hits = body.split(term, 4).length - 1
    candidate.score =
      weight +
      (locations.size - 1) * 10 +
      hits * 2 +
      (meta.includes(term) ? 4 : 0) +
      (9 * overlap(tokens, titleTerms)) / tokens.size +
      (7 * overlap(tokens, pathTerms)) / tokens.size -
      (count === 1 ? 10 : 0) -
      Math.max(0, count - 6) * 4
    if (locations.size === 1 && locations.has('copy') && hits < 2) candidate.score -= 10
  }
  const candidates = [...sources.values()].sort((a, b) => b.score - a.score)
  const fallback = /^(example|localhost|test|demo|www)$/.test(address.brand)
    ? ''
    : phrase(address.brand.replaceAll('-', ' '))
  const seed = candidates[0]?.term || fallback
  return { ...address, head, meta, seed, candidates }
}
