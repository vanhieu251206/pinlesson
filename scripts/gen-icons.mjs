// Tạo icon app từ logo gốc (PNG nền bo góc, viền trắng) bằng canvas của Chromium (Playwright).
// Chạy: npm run icons [đường-dẫn-logo.png]   (mặc định ../docs/ver 2.png, lưu bản gốc đã cắt vào assets/logo-1024.png)
//
// Logo gốc có khối nền bo góc rất tròn + viền trắng. Icon app cần ảnh VUÔNG kín nền (iOS/Android tự bo góc),
// nên: cắt theo khối nền, lấp 4 góc bằng màu nền chuyển tiếp lấy từ chính logo, rồi xuất các cỡ.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const srcPath = process.argv[2] || (existsSync(here('../assets/logo-1024.png')) ? here('../assets/logo-1024.png') : here('../../docs/ver 2.png'))
const src = 'data:image/png;base64,' + readFileSync(srcPath).toString('base64')

const b = await chromium.launch()
const p = await b.newPage()
const out = await p.evaluate(async (src) => {
  const img = new Image(); img.src = src; await img.decode()
  const W = img.width, H = img.height
  const c0 = new OffscreenCanvas(W, H); const x0 = c0.getContext('2d'); x0.drawImage(img, 0, 0)
  const d = x0.getImageData(0, 0, W, H).data
  const px = (i, j) => { const k = (j * W + i) * 4; return [d[k], d[k + 1], d[k + 2]] }
  const dark = (i, j) => { const [r, g, bb] = px(i, j); return r + g + bb < 300 }
  const mx = W >> 1, my = H >> 1
  // khối nền: dò từ 4 cạnh vào giữa (ảnh đã là bản vuông kín nền thì L=T=0)
  let L = 0; while (L < mx && !dark(L, my)) L++
  let R = W - 1; while (R > mx && !dark(R, my)) R--
  let T = 0; while (T < my && !dark(mx, T)) T++
  let B = H - 1; while (B > my && !dark(mx, B)) B--
  const S = Math.min(R - L, B - T)
  let k = 0; while (k < S / 2 && !dark(L + k, T + k)) k++
  const radius = Math.min(S / 2, k / (1 - Math.SQRT1_2)) // bán kính bo góc của khối nền
  const hex = (a) => '#' + a.map((v) => v.toString(16).padStart(2, '0')).join('')
  // màu 4 góc lấy ở bên trong khối nền, gần góc
  const ins = Math.round(radius * 0.45)
  const cTL = px(L + ins, T + ins), cTR = px(R - ins, T + ins), cBL = px(L + ins, B - ins), cBR = px(R - ins, B - ins)

  // bản gốc vuông 1024 kín nền
  const N = 1024, sc = N / S
  const m = new OffscreenCanvas(N, N); const x = m.getContext('2d')
  // nền: nội suy 4 màu góc
  const bg = x.createImageData(N, N)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / (N - 1), v = j / (N - 1), o = (j * N + i) * 4
    for (let ch = 0; ch < 3; ch++) bg.data[o + ch] = (1 - u) * (1 - v) * cTL[ch] + u * (1 - v) * cTR[ch] + (1 - u) * v * cBL[ch] + u * v * cBR[ch]
    bg.data[o + 3] = 255
  }
  x.putImageData(bg, 0, 0)
  const plain = new OffscreenCanvas(N, N); plain.getContext('2d').putImageData(bg, 0, 0) // nền trơn, dùng cho icon thu nhỏ
  // logo, cắt mềm theo khối nền (lùi vào chút để bỏ viền sáng), không lộ mép
  const lay = new OffscreenCanvas(N, N); const y = lay.getContext('2d')
  y.drawImage(img, L, T, S, S, 0, 0, N, N)
  const inset = 10 * sc + 6, rr = Math.max(0, radius * sc - inset)
  const mask = new OffscreenCanvas(N, N); const z = mask.getContext('2d')
  z.filter = 'blur(6px)'; z.fillStyle = '#000'; z.beginPath(); z.roundRect(inset, inset, N - inset * 2, N - inset * 2, rr); z.fill()
  y.globalCompositeOperation = 'destination-in'; y.drawImage(mask, 0, 0)
  x.drawImage(lay, 0, 0)

  const toB64 = async (cv) => { const bl = await cv.convertToBlob({ type: 'image/png' }); const buf = new Uint8Array(await bl.arrayBuffer()); let s = ''; for (const ch of buf) s += String.fromCharCode(ch); return btoa(s) }
  const make = async (size, { round = 0, scale = 1 } = {}) => {
    const cv = new OffscreenCanvas(size, size); const g = cv.getContext('2d')
    g.imageSmoothingQuality = 'high'
    if (round) { g.beginPath(); g.roundRect(0, 0, size, size, size * round); g.clip() }
    const s2 = size * scale, o = (size - s2) / 2
    if (scale < 1) {
      // nền trơn + logo thu nhỏ có mép mờ dần → không lộ đường viền vuông
      g.drawImage(plain, 0, 0, size, size)
      const t = new OffscreenCanvas(size, size); const h = t.getContext('2d')
      h.drawImage(m, o, o, s2, s2)
      const f = new OffscreenCanvas(size, size); const fz = f.getContext('2d')
      const fe = size * 0.04
      fz.filter = `blur(${fe}px)`; fz.fillStyle = '#000'; fz.fillRect(o + fe, o + fe, s2 - fe * 2, s2 - fe * 2)
      h.globalCompositeOperation = 'destination-in'; h.drawImage(f, 0, 0)
      g.drawImage(t, 0, 0)
    } else g.drawImage(m, o, o, s2, s2)
    return toB64(cv)
  }
  return {
    info: { W, H, L, R, T, B, radius: Math.round(radius), colors: [cTL, cTR, cBL, cBR].map(hex) },
    master: await toB64(m),
    'icon-192.png': await make(192, { round: 0.22 }),
    'icon-512.png': await make(512, { round: 0.22 }),
    'apple-touch-icon.png': await make(180),            // iOS tự bo góc, cần vuông kín nền
    'maskable-512.png': await make(512, { scale: 0.84 }), // Android cắt tròn/vuông: thu nhỏ để tai cú + sách nằm trong vùng an toàn
    fav: await make(64, { round: 0.22 }),
  }
}, src)
await b.close()

console.log('logo gốc:', JSON.stringify(out.info))
mkdirSync(here('../assets'), { recursive: true })
if (srcPath !== here('../assets/logo-1024.png')) writeFileSync(here('../assets/logo-1024.png'), Buffer.from(out.master, 'base64'))
for (const n of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'maskable-512.png']) writeFileSync(here('../public/' + n), Buffer.from(out[n], 'base64'))
// favicon dạng SVG (giữ tên icon.svg mà index.html + manifest đang dùng), nhúng ảnh PNG 64px
writeFileSync(here('../public/icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 64 64"><image width="64" height="64" xlink:href="data:image/png;base64,${out.fav}"/></svg>\n`)
console.log('ok: public/icon-192.png, icon-512.png, apple-touch-icon.png, maskable-512.png, icon.svg + assets/logo-1024.png')
