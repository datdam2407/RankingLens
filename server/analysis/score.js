const weights = [20, 20, 18, 12, 10, 8, 7, 5]

// A pillar is a weighted average of its observed signals only. Prioritize
// usability and access over optional hints (e.g. a missing favicon).
const importance = new Map(
  Object.entries({
    'http-status': 4,
    'html-size': 3,
    https: 3,
    'mobile-parity': 3,
    lcp: 3,
    inp: 3,
    cls: 3,
    ttfb: 2,
    'psi-performance': 2,
    title: 2,
    h1: 3,
    'content-depth': 3,
    'image-alt': 2,
    'robots-google': 4,
    indexability: 4,
    canonical: 3,
    sitemap: 2,
    author: 2,
    dates: 3,
    'editorial-residue': 3,
    interaction: 3,
    'json-ld': 4,
    'schema-ssr': 3,
    'open-graph': 2,
    'raw-coverage': 4,
    'robots-ai': 2,
    llms: 2,
    privacy: 3,
    'opt-out': 3,
    axe: 4,
    'web-risk': 4,
    gsc: 2,
  }),
)

export function scoreChecks(checks, flags = {}) {
  const failed = new Set(checks.filter((c) => c.status === 'fail').map((c) => c.id))
  const servingCritical = flags.servingCritical || failed.has('http-status') || failed.has('html-size')
  const gates = []
  const pillars = weights.map((weight, i) => {
    let earned = 0
    let possible = 0
    for (const c of checks) {
      if (c.pillar !== i || c.status === 'unknown') continue
      const value = importance.get(c.id) ?? 1
      possible += value
      if (c.status === 'pass') earned += value
      if (c.status === 'warn') earned += value / 2
    }
    let score = possible ? Math.round((100 * earned) / possible) : null
    if (i === 0 && servingCritical && score !== null) score = Math.min(score, 40)
    return { score, weight }
  })
  const measured = pillars.filter((p) => p.score !== null)
  const possible = measured.reduce((sum, p) => sum + p.weight, 0)
  const earned = measured.reduce((sum, p) => sum + p.score * p.weight, 0)
  let score = possible ? Math.round(earned / possible) : null

  if (servingCritical)
    gates.push('HTTP không trả 200 hoặc HTML vượt giới hạn: trụ cột kỹ thuật tối đa 40/100.')
  const blockers = []
  if (flags.noindex || failed.has('indexability')) blockers.push('noindex')
  if (flags.robotsBlocked || failed.has('robots-google')) blockers.push('robots.txt chặn Googlebot')
  if (flags.canonicalMismatch || failed.has('canonical')) blockers.push('canonical sai đích')
  if (blockers.length) {
    gates.push(`Tổng điểm tối đa 35/100: ${blockers.join(', ')}.`)
    if (score !== null) score = Math.min(score, 35)
  }
  if (flags.unsafe || failed.has('web-risk')) {
    gates.unshift('Web Risk cảnh báo URL không an toàn: tổng điểm 0/100.')
    score = 0
  }
  return { score, gates, pillars }
}
