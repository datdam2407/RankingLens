import test from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import { enrichKeywords, keywordCSV, parseQueries, suggestKeywords } from '../shared/keywords.js'

const horoscope = 'https://www.star.example/us/index.aspx'
const tarot = 'https://cards.example/yes-no-tarot/'

function checkGroups(groups) {
  assert.ok(groups.length)
  assert.equal(new Set(groups.map((g) => g.primary)).size, groups.length)
  for (const g of groups) {
    assert.equal(g.primary, g.primary.toLowerCase())
    assert.ok(g.secondary.length >= 2)
    assert.ok(new Set(g.questions).size >= 5)
    assert.ok(g.questions.every((q) => q.endsWith('?')))
    assert.ok(['P0', 'P1', 'P2'].includes(g.priority))
    for (const key of ['topic', 'primary', 'intent', 'placement', 'action', 'angle', 'channels'])
      assert.ok(g[key]?.trim(), key)
    assert.match(g.channels, /Prompt:/)
    assert.ok(g.stats == null)
  }
}

test('horoscope home is a multi-section hub, not an index.aspx keyword', () => {
  const groups = suggestKeywords({ url: horoscope, title: 'Daily Horoscope & Zodiac Signs' })
  checkGroups(groups)
  assert.ok(groups.length >= 6)
  assert.equal(groups[0].primary, 'daily horoscope')
  for (const expected of ['zodiac signs', 'love compatibility', 'free birth chart'])
    assert.ok(groups.some((g) => g.primary === expected))
  const sign = suggestKeywords({
    url: 'https://www.star.example/us/aries.aspx',
    h1: ['Aries Daily Horoscope'],
  })
  assert.equal(sign[0].primary, 'aries daily horoscope')
})

test('tarot tool focuses on its own use cases, independent of domain or nav', () => {
  for (const page of [
    { url: tarot },
    { title: 'Yes/No Tarot Reading | My Site', text: 'Daily horoscope. Zodiac signs.' },
  ]) {
    const groups = suggestKeywords(page)
    checkGroups(groups)
    assert.equal(groups[0].primary, 'yes or no tarot')
    assert.ok(groups.length >= 5)
    assert.ok(groups.every((g) => g.primary.includes('tarot')))
  }
})

test('title, slug, H1, and topical headings produce specific on-page groups', () => {
  const groups = suggestKeywords({
    url: 'https://example.com/blog/how-to-brew-cold-coffee.html?ref=sidebar',
    title: 'How to Brew Cold Coffee | Example',
    h1: ['How to Brew Cold Coffee'],
    description: 'Learn to make great coffee at home.',
    headings: [
      'Home',
      'Shop Now',
      'Skip to content',
      'Cold Coffee Ratio',
      'How to Store Cold Coffee',
      'Contact Us',
      'Unrelated Topics',
    ],
  })
  checkGroups(groups)
  assert.equal(groups[0].primary, 'how to brew cold coffee')
  assert.match(groups[0].intent, /Step-by-step/)
  assert.ok(groups.some((g) => g.primary === 'cold coffee ratio'))
  assert.doesNotMatch(groups.map((g) => g.primary).join(','), /contact|menu|unrelated|skip|ref|html|example/)
})

test('weak-title pages recover a repeated phrase or description without menu labels', () => {
  const page = {
    url: 'https://example.com/us/index.aspx',
    title: 'Home | Example',
    headings: ['Menu', 'See more', 'Login', 'Shop Now', 'Help Center', 'Accept Cookies'],
  }
  assert.deepEqual(suggestKeywords(page), [])
  const body =
    'Cold brew coffee is easy to make. Try our cold brew coffee with cream. Cold brew coffee can be made overnight.'
  assert.equal(suggestKeywords({ ...page, text: body })[0].primary, 'cold brew coffee')
  assert.equal(
    suggestKeywords({ ...page, description: 'Discover personalised jewellery for women.' })[0].primary,
    'personalized jewelry for women',
  )
  assert.equal(
    suggestKeywords({ url: 'https://example.com/en-US/business/mortgage-calculator.aspx' })[0].primary,
    'mortgage calculator',
  )
})

test('page type changes the user questions, placements and evidence suggestions', () => {
  for (const [name, intent] of [
    ['Banana Bread Recipe', /Recipe/],
    ['Income Tax Calculator', /Interactive/],
    ['Plumber in Denver', /Local/],
    ['Best Running Shoes', /Commercial/],
  ]) {
    const groups = suggestKeywords({ title: name })
    checkGroups(groups)
    assert.match(groups[0].intent, intent)
    assert.notEqual(groups[0].action, groups[1].action)
    assert.notEqual(groups[0].angle, groups[1].angle)
  }
})

test('GSC queries support BOM, quoted thousands, zeros, percentages, and unknowns', () => {
  const rows = parseQueries(
    '\uFEFFTop queries,Clicks,Impressions,CTR,Position\r\n"Daily Horoscope",0,"1,234",0%,18.5\r\n"Sun, moon",3,60,5%,4\r\nUnknown,,—,N/A,0',
    horoscope,
  )
  assert.deepEqual(rows[0], {
    query: 'daily horoscope',
    clicks: 0,
    impressions: 1234,
    ctr: 0,
    position: 18.5,
    volume: null,
    cannibalization: false,
  })
  assert.equal(rows[1].query, 'sun, moon')
  assert.equal(rows[1].ctr, 0.05)
  for (const field of ['clicks', 'impressions', 'ctr', 'position', 'volume'])
    assert.equal(rows[2][field], null)
})

test('only US target metrics are used; a distinct US URL on-site is a possible collision', () => {
  const input = [
    'Country;Page;Query;Clicks;Impressions;CTR;Position;Volume',
    `USA;${horoscope}?utm_source=email;Daily Horoscope;1;10;10%;7;1500`,
    'United States;/us/index.aspx;Daily Horoscope;3;30;10%;3;1500',
    'US;https://star.example/us/other;Daily Horoscope;100;1000;10%;5;1500',
    `MY;${horoscope};Daily Horoscope;100;1000;10%;5;1500`,
    `CA;${horoscope};Daily Horoscope;100;1000;10%;5;1500`,
    `US;${horoscope};Zodiac signs;2;10;20%;3,5;`,
    'US;https://example.com/us/other;Zodiac signs;20;100;20%;3;100',
    'CA;/us/other;Zodiac signs;1;10;10%;1;100',
    'US;/us/other;Only other page;1;10;10%;1;100',
  ].join('\n')
  const rows = parseQueries(input, horoscope)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], {
    query: 'daily horoscope',
    clicks: 4,
    impressions: 40,
    ctr: 0.1,
    position: 4,
    volume: 1500,
    cannibalization: true,
  })
  assert.equal(rows[1].position, 3.5)
  assert.equal(rows[1].cannibalization, false)
})

test('Bing grounding queries are not treated as GSC data or monthly volume', () => {
  const rows = parseQueries(
    'Grounding queries\tCitations\tCountry\nyes or no tarot\t42\tUS\nweekly horoscope\t88\tGB',
    tarot,
  )
  assert.deepEqual(rows, [
    {
      query: 'yes or no tarot',
      clicks: null,
      impressions: null,
      position: null,
      volume: null,
      ctr: null,
      cannibalization: false,
    },
  ])
  assert.equal(parseQueries('Keyword,Volume\nBirth chart,125', horoscope)[0].volume, 125)
  assert.equal(parseQueries('Grounding query\nDaily Horoscope', horoscope)[0].query, 'daily horoscope')
})

test('unusable CSV exports display actionable Vietnamese errors', () => {
  assert.throws(() => parseQueries(''), /trống/)
  assert.throws(() => parseQueries('Clicks,Impressions\n1,3'), /cột truy vấn/)
  assert.throws(() => parseQueries('Query,Impressions\n"open quote,4'), /ngoặc kép/)
  assert.throws(() => parseQueries('Query,Country\ncoffee,Canada'), /Mỹ/)
  assert.throws(() => parseQueries('Keyword,Page\ncoffee,https://elsewhere.example/', horoscope), /URL/)
})

test('enrichment is immutable and attributes stats to one exact query, not a whole theme', () => {
  const base = suggestKeywords({ url: horoscope, title: 'Daily Horoscope & Zodiac Signs' })
  const imported = parseQueries(
    'Query,Impressions,Position\nDAILY HOROSCOPE,50,2\nhoroscope today,500,8\nzodiac sign dates,60,12\nleo daily horoscope,130,15\nplumbing service,6000,12',
    horoscope,
  )
  const groups = enrichKeywords(base, imported)
  assert.equal(groups[0].stats.impressions, 50)
  assert.equal(groups[1].stats.query, 'zodiac sign dates')
  assert.equal(groups[2].stats, null)
  assert.equal(groups.find((g) => g.primary === 'leo daily horoscope').stats.impressions, 130)
  assert.ok(!groups.some((g) => g.primary === 'plumbing service'))
  assert.deepEqual(base, suggestKeywords({ url: horoscope, title: 'Daily Horoscope & Zodiac Signs' }))
})

test('generic modifiers do not cause unrelated CSV matches; query-only pages can recover', () => {
  const rows = parseQueries(
    'Query,Country,Position\ndaily news,USA,9\nhow does a birth chart work?,Mỹ,11\ndaily horoscope,MY,13',
    horoscope,
  )
  assert.equal(rows.length, 2)
  const groups = enrichKeywords(
    suggestKeywords({ url: horoscope, title: 'Daily Horoscope & Zodiac Signs' }),
    rows,
  )
  assert.ok(!groups.some((g) => g.primary === 'daily news'))
  const imported = groups.find((g) => g.primary === 'how does a birth chart work?')
  assert.equal(imported.priority, 'P1')
  assert.ok(imported.questions.every((q) => !q.includes('how does a birth chart work?')))
  assert.equal(enrichKeywords([], rows).length, 2)
})

test('comparison pages address actual trade-offs between the two subjects', () => {
  const groups = suggestKeywords({ title: 'Cold Brew vs Iced Coffee | Brew Lab' })
  checkGroups(groups)
  assert.equal(groups[0].primary, 'cold brew vs iced coffee')
  assert.match(groups[0].questions[0], /cold brew and iced coffee/)
  assert.equal(groups[1].primary, 'cold brew vs iced coffee pros and cons')
})

test('14-column spreadsheet export is formula-safe and never fabricates metrics', () => {
  const groups = suggestKeywords({ url: tarot })
  const idea = {
    ...groups[0],
    topic: '  =2+2',
    primary: '+test',
    secondary: ['@SUM(A1:A3)'],
    angle: '-123',
    channels: '\t=SUM(A1)',
  }
  const file = keywordCSV([idea, ...groups], tarot)
  const [headers, first, ...rows] = Papa.parse(file).data
  assert.equal(headers.length, 14)
  assert.equal(headers[7], 'GSC Impr / Pos / CTR')
  assert.ok(rows.every((row) => row.length === 14 && row[9] === tarot))
  for (const i of [0, 2, 3, 12, 13]) assert.ok(first[i].startsWith("'"), first[i])
  for (const i of [5, 6, 7, 10]) assert.equal(first[i], '')
  const enriched = enrichKeywords(
    groups,
    parseQueries('Query,Volume,CTR,Position,Impressions\nyes no tarot,230,8.2%,7.25,400', tarot),
  )
  const row = Papa.parse(keywordCSV(enriched, tarot)).data[1]
  assert.equal(row[5], '230 [yes no tarot]')
  assert.equal(row[6], '')
  assert.equal(row[7], '400 / 7.25 / 8.2% [yes no tarot]')
})
