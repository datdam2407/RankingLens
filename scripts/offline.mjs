// Package the same tested client and its Web Worker for direct, offline file use.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const asset = (name, encoding = 'utf8') => readFileSync(join('dist', name), encoding)
const icon = 'data:image/svg+xml;base64,' + asset('favicon.svg', 'base64')
const html = asset('index.html')
  .replace('/favicon.svg', icon)
  .replace(/<script type="module" crossorigin src="(\/assets\/[^"/]+\.js)"><\/script>/, (_, file) => {
    const script = asset(file)
      .replaceAll('/favicon.svg', icon)
      .replace(/<\/script/gi, '<\\/script')
    return `<script type="module">${script}</script>`
  })
  .replace(/<link rel="stylesheet" crossorigin href="(\/assets\/[^"/]+\.css)">/, (_, file) => {
    const styles = asset(file).replace(
      /url\(["']?(\/assets\/[^"')]+\.woff2)["']?\)/g,
      (_, font) => `url('data:font/woff2;base64,${asset(font, 'base64')}')`,
    )
    return `<style>${styles}</style>`
  })
if (
  html.includes('src="/assets/') ||
  html.includes('href="/assets/') ||
  html.includes('/assets/inter-') ||
  !html.includes('<style>')
)
  throw new Error('Incomplete offline export')
writeFileSync('RankLens-Offline.html', html)
