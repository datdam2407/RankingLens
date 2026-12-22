import { horoscopeHub, yesNoTarot } from './astrology.js'
import { overlap, phrase, signals, words } from './signals.js'
import { queryKey } from './queries.js'

export { parseQueries, keywordCSV } from './queries.js'

// Suggested page sections are editorial hypotheses, not traffic forecasts.
// Keep the observed vocabulary of the page; use templates for intent and
// treatment rather than assuming every page sells a product.
function profile({ seed, head, path, meta }) {
  const key = `${seed} ${head}`
  if (
    /\brecipes?\b/.test(key) ||
    (/\bingredients\b/.test(meta) && /\b(?:cook time|servings|preheat|bake)\b/.test(meta))
  )
    return 'recipe'
  if (/^(?:how (?:to|can i|do i)|learn to|steps to) /.test(seed)) return 'tutorial'
  if (/^.+ (?:vs|versus) .+$/.test(seed)) return 'comparison'
  if (
    /\b(?:calculator|converter|generator|checker|estimator|simulator|tracker|counter|quiz|analyzer|planner|timer)\b/.test(
      key,
    )
  )
    return 'tool'
  if (
    /\b(?:near me|plumbers?|plumbing|roofing|cleaning service|remodeling|dentists?|lawyers?|attorneys?|clinics?|contractors?|repair|restaurants?|hotels?|landscaping|moving company|electricians?|services? in)\b/.test(
      key,
    ) ||
    /\b(?:service area|request a quote|schedule an appointment|book an appointment)\b/.test(meta)
  )
    return 'service'
  if (
    /\b(?:best|vs|versus|reviews?|compare|pricing|buy|shopping|deals|alternatives?)\b/.test(key) ||
    /\/(?:products?|collections|shop|store|category)\//.test(path) ||
    /\b(?:add to cart|in stock|free shipping|add to bag|start free trial)\b/.test(meta)
  )
    return 'commercial'
  return 'guide'
}

// Separate noun and verb phrases so questions are not built as “what is how to…”.
function subject(keyword) {
  return (
    keyword
      .replace(/[?!]+$/, '')
      .replace(/^(?:how|what) (?:much )?(?:does|do) (.+) (?:work|mean|cost)$/, '$1')
      .replace(/^(?:what (?:is|are)|where (?:can|do) i (?:find|buy|get)|is|are) /, '')
      .replace(/^(?:the )?(?:best|top|buy|free|online|the|an?) /, '')
      .replace(/ (?:reviews?|guide|pricing|examples?|recipes?|online|near me|worth it)$/, '') || keyword
  )
}
function verb(keyword) {
  return keyword.replace(/^(?:how (?:to|can i|do i)|learn to|steps to) /, '').replace(/[?!]+$/, '')
}

function capitalize(text) {
  return text.replace(/(^|[ -])[a-z]/g, (c) => c.toUpperCase())
}

function plan(primary, label, secondary, questions, intent, priority, placement, action, angle, channel) {
  return {
    topic: label,
    primary,
    secondary: [...new Set(secondary.filter((k) => k !== primary))],
    questions: [...new Set(questions)],
    intent,
    priority,
    placement,
    action,
    angle,
    channels: `${channel} · Prompt: “${questions[0]}”`,
  }
}

function mainSection(keyword, kind) {
  const s = subject(keyword)
  const title = capitalize(s)
  const placement = 'Title, H1 và phần đầu trang'
  switch (kind) {
    case 'recipe':
      return plan(
        keyword,
        title,
        [`${s} recipe`, `how to make ${s}`, `homemade ${s}`, `easy ${s} recipe`],
        [
          `How do I make ${s} at home?`,
          `What ingredients do I need for ${s}?`,
          `How long does it take to make ${s}?`,
          `Can I make ${s} ahead of time?`,
          `What are common mistakes when making ${s}?`,
        ],
        'Informational · Recipe',
        'P0',
        placement,
        `Đưa “${keyword}” vào tiêu đề tự nhiên. Hiển thị khẩu phần, thời gian chuẩn bị và nút nhảy tới công thức ngay dưới ảnh thành phẩm.`,
        'Chụp ảnh các mốc quan trọng của một lần nấu thử, ghi lượng theo cả đơn vị Mỹ và hệ mét, kèm dấu hiệu nhận biết món đã đạt.',
        'Pinterest + YouTube',
      )
    case 'tool': {
      const tool = /^[aeiou]/.test(s) ? `an ${s}` : `a ${s}`
      return plan(
        keyword,
        title,
        [`${s} online`, `how to use ${tool}`, `${s} instructions`, `${s} results`],
        [
          `Where can I try ${tool} online?`,
          `What information do I need to use ${tool}?`,
          `How do I interpret the results from ${tool}?`,
          `Can I see a worked example for ${tool}?`,
          `What are the limitations of ${tool}?`,
        ],
        'Interactive · Online tool',
        'P0',
        placement,
        `Đặt công cụ “${keyword}” trước phần giải thích dài. Ghi rõ đơn vị, dữ liệu bắt buộc và cách hiểu kết quả ngay cạnh trường nhập.`,
        'Cung cấp một bộ dữ liệu mẫu có thể chạy lại, ảnh kết quả thực và giải thích giới hạn của phép tính hoặc quy tắc xử lý.',
        'Google Search + YouTube',
      )
    }
    case 'comparison': {
      const [a, b] = keyword.split(/ (?:vs|versus) /)
      return plan(
        keyword,
        title,
        [`${b} vs ${a}`, `difference between ${a} and ${b}`, `${a} and ${b} comparison`],
        [
          `What is the difference between ${a} and ${b}?`,
          `When should I choose ${a} over ${b}?`,
          `How do ${a} and ${b} compare for beginners?`,
          `What are the advantages of ${b} over ${a}?`,
          `Where can I see ${a} and ${b} compared side by side?`,
        ],
        'Comparative · Side-by-side guide',
        'P0',
        placement,
        `Tóm tắt khác biệt chính giữa “${a}” và “${b}”, tiếp theo là bảng đối chiếu theo cùng tiêu chí. Nêu rõ mỗi bên phù hợp khi nào.`,
        'Dùng cùng một tình huống cho cả hai lựa chọn. Công khai điều kiện thử, bằng chứng và giới hạn của kết luận.',
        'YouTube so sánh + Google Search',
      )
    }
    case 'tutorial': {
      const v = verb(keyword)
      return plan(
        keyword,
        capitalize(v),
        [`how to ${v}`, `best way to ${v}`, `how to ${v} step by step`, `how to ${v} for beginners`],
        [
          `How do I ${v} step by step?`,
          `What do I need before I ${v}?`,
          `How long does it take to ${v}?`,
          `What is the easiest way to ${v}?`,
          `How do I know if I managed to ${v} correctly?`,
        ],
        'Informational · Step-by-step guide',
        'P0',
        placement,
        `Trả lời “${keyword}” trong một đoạn ngắn rồi đánh số các bước. Đặt điều kiện cần có trước bước đầu tiên.`,
        'Ghi lại lần thực hiện thật, thời gian từng bước, ảnh ở các điểm dễ sai và tiêu chí nhận biết kết quả đúng.',
        'YouTube + Google Search',
      )
    }
    case 'service':
      return plan(
        keyword,
        title,
        [`${s} cost`, `${s} reviews`, `best ${s}`, `${s} availability`],
        [
          `How much should I budget for ${s}?`,
          `How do I compare options for ${s}?`,
          `Where can I find verified reviews for ${s}?`,
          `How far ahead should I book ${s}?`,
          `What should I ask before booking ${s}?`,
        ],
        'Local · Service page',
        'P0',
        placement,
        `Nêu rõ “${keyword}”, địa bàn thực sự phục vụ, giờ hoạt động theo múi giờ địa phương và cách đặt lịch ngay trên màn hình đầu.`,
        'Mô tả một trường hợp có thật tại địa bàn, khoảng thời gian từ liên hệ tới hoàn tất và khoản nào đã bao gồm. Chỉ đăng ví dụ được phép.',
        'Google Business Profile + Google Search',
      )
    case 'commercial':
      return plan(
        keyword,
        title,
        [`${s} reviews`, `${s} comparison`, `${s} pricing`, `${s} alternatives`],
        [
          `What should I compare when shopping for ${s}?`,
          `How much should I budget for ${s}?`,
          `Where can I find independent reviews of ${s}?`,
          `What are the pros and cons of ${s}?`,
          `Which alternatives to ${s} are worth considering?`,
        ],
        'Commercial · Buying decision',
        'P0',
        placement,
        `Nêu “${keyword}”, đối tượng phù hợp và tiêu chí lựa chọn đầu tiên. Dẫn tới giá hoặc bảng so sánh ngay tại phần tóm tắt.`,
        'Công khai phương pháp so sánh, ngày kiểm tra và chi phí thực khi mua tại Mỹ. Phân biệt thông số công bố với kết quả tự đo.',
        'Google Search + YouTube review',
      )
    default:
      return plan(
        keyword,
        title,
        [`${s} explained`, `${s} examples`, `${s} for beginners`, `${s} guide`],
        [
          `What should I know about ${s}?`,
          `How can I get started with ${s}?`,
          `Where can I see a practical example of ${s}?`,
          `What are common misconceptions about ${s}?`,
          `Which sources explain ${s} in plain English?`,
        ],
        'Informational · Topic guide',
        'P0',
        placement,
        `Kiểm tra “${keyword}” có diễn đạt đúng nội dung chính không. Nếu đúng, dùng tự nhiên trong tiêu đề và trả lời thẳng câu hỏi chính ở đoạn mở đầu.`,
        `Minh họa “${s}” bằng một tình huống thực, có bối cảnh, kết quả và giới hạn áp dụng. Nêu tác giả và nguồn có thể kiểm chứng.`,
        'Google Search + YouTube giải thích',
      )
  }
}

function supportingSection(keyword, priority = 'P1') {
  const kind = profile({ seed: keyword, head: '', path: '', meta: '' })
  const idea = mainSection(keyword, kind)
  const action =
    {
      tutorial: `Liệt kê các bước cho “${keyword}” ngay tại mục liên quan, kèm dấu hiệu để tự kiểm tra kết quả.`,
      comparison: `Thêm bảng đối chiếu “${keyword}” và giải thích tiêu chí nào thay đổi lựa chọn.`,
      commercial: `Gắn “${keyword}” với một tiêu chí lựa chọn, thông số có nguồn hoặc kết quả thử nghiệm thay vì chỉ thêm từ khóa.`,
      tool: `Dùng một phép thử cho “${keyword}” để cho thấy đầu vào nào làm thay đổi kết quả.`,
      service: `Dẫn từ “${keyword}” tới phạm vi dịch vụ, điều kiện áp dụng và một ví dụ tại khu vực phục vụ.`,
    }[kind] ??
    `Chỉ giữ mục “${keyword}” nếu đúng mục đích trang. Trả lời ngắn ngay dưới H2, tiếp theo là ví dụ và liên kết tới nguồn kiểm chứng.`
  return { ...idea, priority, placement: `H2 hoặc FAQ về “${keyword}”`, action }
}

// A second intent is useful even when a page has no subheadings. It shares
// the same owner URL; these are not requests to publish separate thin pages.
function companion(keyword, kind) {
  const s = subject(keyword)
  const title = capitalize(s)
  switch (kind) {
    case 'tutorial': {
      const v = verb(keyword)
      return plan(
        `how long does it take to ${v}`,
        'Time & Preparation',
        [`time needed to ${v}`, `what do i need to ${v}`, `fastest way to ${v}`],
        [
          `How long will it take a beginner to ${v}?`,
          `Can I ${v} in one day?`,
          `How can I prepare to ${v}?`,
          `What can slow me down when I try to ${v}?`,
          `How can I ${v} faster without skipping steps?`,
        ],
        'Informational · Planning checklist',
        'P1',
        'Danh sách chuẩn bị trước bước một',
        `Nêu thời gian và điều kiện cần có cho “${v}”. Tách thời gian chờ khỏi thời gian thực hiện khi có thể.`,
        'So sánh hai lần làm với điều kiện khác nhau, ghi rõ nguyên nhân chênh lệch và phần việc có thể chuẩn bị sớm.',
        'YouTube Shorts + Google Search',
      )
    }
    case 'recipe':
      return plan(
        `${s} ingredients`,
        'Ingredients & Substitutions',
        [`${s} substitutions`, `${s} ingredient list`, `${s} variations`],
        [
          `What can I substitute when making ${s}?`,
          `How do I adjust the ingredients for a smaller batch of ${s}?`,
          `Which ingredients affect the texture of ${s}?`,
          `Can I double the recipe for ${s}?`,
          `What changes the flavor of ${s} the most?`,
        ],
        'Informational · Recipe variations',
        'P1',
        'Bảng nguyên liệu và phần thay thế',
        `Đặt các phương án thay thế đã thử cạnh nguyên liệu gốc của “${s}”. Ghi rõ định lượng cho từng khẩu phần.`,
        'Nấu hai phiên bản chỉ thay đổi một thành phần, đối chiếu ảnh mặt cắt, hương vị và thời gian thực hiện.',
        'Pinterest + Instagram Reels',
      )
    case 'comparison': {
      const [a, b] = keyword.split(/ (?:vs|versus) /)
      return plan(
        `${s} pros and cons`,
        'Trade-offs',
        [`${a} advantages`, `${b} advantages`, `${s} drawbacks`],
        [
          `What are the drawbacks of choosing ${a} over ${b}?`,
          `What are the limitations of ${b} compared with ${a}?`,
          `When is neither ${a} nor ${b} the right fit?`,
          `Who benefits most from choosing ${a} instead of ${b}?`,
          `How can I test ${a} and ${b} in a real situation?`,
        ],
        'Comparative · Decision criteria',
        'P1',
        'Mục ưu và nhược điểm sau bảng so sánh',
        `Đưa ví dụ lựa chọn “${a}” và một tình huống ngược lại phù hợp hơn với “${b}”. Nêu đánh đổi cụ thể.`,
        'Minh họa cách thay đổi thứ tự ưu tiên các tiêu chí có thể đảo ngược kết luận, kèm nguồn cho từng tiêu chí.',
        'Google Search + YouTube',
      )
    }
    case 'tool':
      return plan(
        `${s} example`,
        `${title} Examples`,
        [`sample ${s} results`, `${s} input example`, `${s} walkthrough`],
        [
          `Where can I find ${s} examples with sample inputs?`,
          `How do I check my ${s} results?`,
          `What can cause unexpected ${s} results?`,
          `How can I compare two ${s} results?`,
          `What are the most common ${s} input mistakes?`,
        ],
        'Informational · Worked example',
        'P1',
        'Ví dụ dưới kết quả công cụ',
        `Cho thử “${s}” bằng dữ liệu mẫu, giải thích từng trường và hiển thị kết quả kỳ vọng cạnh đầu vào.`,
        'Thay đổi từng đầu vào trên cùng một ví dụ, đánh dấu phần kết quả thay đổi và chỉ cách tự đối chiếu với nguồn gốc.',
        'YouTube hướng dẫn + Google Search',
      )
    case 'service':
    case 'commercial':
      return plan(
        `${s} cost`,
        `${title} Costs`,
        [`average cost of ${s}`, `${s} price range`, `${s} fees`],
        [
          `What is the typical price range for ${s} in the US?`,
          `What is included in the price of ${s}?`,
          `What extra fees should I check for with ${s}?`,
          `How do I compare prices for ${s}?`,
          `What affects the total cost of ${s}?`,
        ],
        'Commercial · Cost breakdown',
        'P1',
        'Bảng giá trước lời kêu gọi hành động',
        `Tách cấu phần chi phí của “${s}” theo USD, ngày cập nhật và điều kiện áp dụng. Nếu phải báo giá, nêu rõ đầu vào cần cung cấp.`,
        'Đưa hai ví dụ tổng chi phí có cùng phạm vi và các phụ phí khác nhau. Phân biệt giá niêm yết, giá ước tính và khoản thanh toán thật.',
        'Google Search + video so sánh',
      )
    default:
      return plan(
        `${s} examples`,
        `${title} Examples`,
        [`${s} use cases`, `real world ${s} examples`, `${s} case study`],
        [
          `What is a simple example of ${s}?`,
          `How can I apply ${s} in a real situation?`,
          `Where can I see a step-by-step example of ${s}?`,
          `What are the limits of ${s}?`,
          `How do I check whether I understood ${s} correctly?`,
        ],
        'Informational · Worked examples',
        'P1',
        'H2 sau phần giải thích chính',
        `Trình bày một ví dụ “${s}” theo thứ tự bối cảnh, cách làm và kết quả. Thêm liên kết nhảy tới ví dụ từ phần mở đầu.`,
        'Dùng dữ liệu tự thu thập hoặc đã được phép chia sẻ, kèm một trường hợp biên và giải thích vì sao kết quả không áp dụng cho mọi người.',
        'YouTube hướng dẫn + Google Search',
      )
  }
}

export function suggestKeywords(page = {}) {
  const info = signals(page)
  const { slug, seed, head, candidates } = info
  if (/\btarot\b/.test(head) && /\byes[\W_]+(?:or[\W_]+)?no\b/.test(head)) return yesNoTarot()
  if (
    !slug &&
    /\b(?:daily |free )?horoscopes?\b/.test(head) &&
    /\b(?:zodiac|astrology|compatibility|birth chart)\b/.test(head)
  )
    return horoscopeHub()
  if (!seed) return []
  const kind = profile(info)
  const groups = [mainSection(seed, kind)]
  if (candidates.length) groups.push(companion(seed, kind))
  const known = new Set(groups.map((g) => g.primary))
  const root = words(seed)
  for (const entry of candidates) {
    if (groups.length >= 7) break
    const { term, tokens, locations } = entry
    if (known.has(term) || tokens.size < 2 || term.split(' ').length > 8) continue
    const shared = overlap(root, tokens)
    if (!shared || shared === tokens.size || (!locations.has('heading') && locations.size < 2)) continue
    if (
      groups.some((g) => {
        const existing = words(g.primary)
        return overlap(existing, tokens) === Math.max(tokens.size, existing.size)
      })
    )
      continue
    groups.push(supportingSection(term, groups.length < 4 ? 'P1' : 'P2'))
    known.add(term)
  }
  return groups
    .filter((group, i) => groups.findIndex((x) => x.primary === group.primary) === i)
    .map((group) => ({ ...group, secondary: group.secondary.filter((term) => !known.has(term)) }))
}

// Prioritize measured near-page-one phrases over unmeasured ones, then
// order by exposure. US volume and GSC impressions are not interchangeable.
function opportunity(a, b) {
  const near = (row) => Number(row.position >= 4 && row.position <= 20)
  return (
    near(b) - near(a) ||
    (b.impressions ?? -1) - (a.impressions ?? -1) ||
    (b.volume ?? -1) - (a.volume ?? -1) ||
    (b.clicks ?? -1) - (a.clicks ?? -1)
  )
}

// These generic modifiers alone don't establish topical relevance. For example,
// “daily news” and “daily horoscope” do not belong to the same subject.
const modifiers = words(
  'daily weekly monthly price pricing cost fees alternative compare comparison advantages reviews example beginner explained result sample instructions walkthrough availability case study input real world',
)

export function enrichKeywords(groups, queries = []) {
  const lookup = new Map(queries.map((row) => [queryKey(row.query), row]))
  const claimed = new Set(groups.map((g) => queryKey(g.primary)))
  const vocabulary = new Set()
  const result = groups.map((g) => {
    for (const term of [g.primary, ...g.secondary]) {
      for (const token of words(term)) if (!modifiers.has(token)) vocabulary.add(token)
    }
    const related = [...g.secondary, ...g.questions]
      .map(queryKey)
      .filter((k) => !claimed.has(k))
      .map((k) => lookup.get(k))
      .filter(Boolean)
      .sort(opportunity)
    const stats = lookup.get(queryKey(g.primary)) ?? related[0] ?? null
    if (stats) claimed.add(queryKey(stats.query))
    return { ...g, stats }
  })
  for (const stats of [...queries].sort(opportunity)) {
    if (result.length >= groups.length + 8) break
    const primary = queryKey(stats.query)
    if (claimed.has(primary) || !phrase(primary)) continue
    if (groups.length && !overlap(words(primary), vocabulary)) continue
    const priority = stats.position >= 4 && stats.position <= 20 ? 'P1' : 'P2'
    const idea = supportingSection(primary, priority)
    if (stats.cannibalization)
      idea.action = `Đối chiếu các URL cùng xuất hiện cho “${primary}” để chọn trang chính theo mục đích tìm kiếm trước khi sửa nội dung.`
    else if (priority === 'P1')
      idea.action = `Kiểm tra kết quả tìm kiếm tại Mỹ cho “${primary}”. Nếu đúng ý định, thêm câu trả lời và bằng chứng trực tiếp trong mục gần nhất trên trang.`
    result.push({ ...idea, stats })
    claimed.add(primary)
  }
  return result
}
