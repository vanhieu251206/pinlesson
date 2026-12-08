// Tạo icon PNG (Android/iOS cần PNG) từ public/icon.svg bằng Chromium của Playwright
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
const svg = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8')
const b = await chromium.launch()
const p = await b.newPage()
for (const [name, size, pad] of [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['apple-touch-icon.png', 180, 0], ['maskable-512.png', 512, 56]]) {
  await p.setViewportSize({ width: size, height: size })
  const inner = pad ? svg.replace('rx="112"', 'rx="0"') : svg
  await p.setContent(`<body style="margin:0;background:${pad ? '#4f46e5' : 'transparent'}"><div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center">${inner.replace('<svg ', `<svg width="${size - pad * 2}" height="${size - pad * 2}" `)}</div></body>`)
  await p.screenshot({ path: new URL('../public/' + name, import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), omitBackground: !pad })
}
await b.close()
console.log('ok')
