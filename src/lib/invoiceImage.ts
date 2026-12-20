import type { Family, Settings } from '@/data/types'
import { type Statement, countText, invoiceView, isFixedLine, settledText } from '@/lib/billing'
import { WD, fmtMonth, weekday } from '@/lib/date'
import { fmt } from '@/lib/money'
import { type Ask, bankName, closingRows } from '@/lib/invoice'

const F = (w: number, size: number) => `${w} ${size}px "Be Vietnam Pro", system-ui, sans-serif`

async function loadImg(url: string): Promise<HTMLImageElement | null> {
  try {
    const blob = await fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('QR'))))
    const src = URL.createObjectURL(blob)
    const img = new Image()
    img.src = src
    await img.decode()
    setTimeout(() => URL.revokeObjectURL(src), 0)
    return img
  } catch { return null }
}

/** Vẽ phiếu học phí thành ảnh PNG (Zalo hiển thị ảnh đẹp hơn tin nhắn dài) */
export async function invoicePng(fam: Family, full: Statement, s: Settings, names: string[], qrUrl: string | null, ask: Ask = { amount: Math.max(0, full.closing) }): Promise<Blob> {
  const st = invoiceView(fam, full) // đợt trước đã thu: không liệt kê lại
  const close = closingRows(fam, st, ask)
  await document.fonts?.ready
  const W = 720, P = 48
  const [qr, logo] = await Promise.all([qrUrl ? loadImg(qrUrl) : null, loadImg(import.meta.env.BASE_URL + 'icon-192.png')])
  const rows = st.lines.length
  const ROW = 70 // mỗi buổi 2 dòng: ngày giờ + nội dung
  // phần tổng: dòng cộng (+ dòng đếm buổi) · trừ/nợ tháng trước · từng buổi nghỉ · đã nhận · cần thanh toán
  const sumH = (st.settled ? 44 : 0) + 44 + 30 + (st.opening ? 44 : 0) + st.refunds.length * 34 + (st.paid ? 44 : 0) + close.reduce((t, r) => t + (r.tone === 'muted' ? 44 : 56), 0)
  const cardH = 62 + Math.max(rows, 1) * ROW + 24 + sumH
  const H = 170 + cardH + 30 + (qr ? 460 : 0) + 70
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')!
  /** Cắt chữ theo chiều rộng thật (font hiện tại), thêm … khi tràn */
  const fit = (t: string, w: number) => {
    if (c.measureText(t).width <= w) return t
    let lo = 0, hi = t.length
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c.measureText(t.slice(0, m) + '…').width <= w) lo = m; else hi = m - 1 }
    return t.slice(0, lo) + '…'
  }
  c.fillStyle = '#f4f5f9'; c.fillRect(0, 0, W, H)

  // đầu phiếu
  c.fillStyle = '#0b3a4f'; c.fillRect(0, 0, W, 200)
  // logo cú mèo góc phải đầu phiếu
  const logoAt = (img: HTMLImageElement, x: number, y: number, size: number, r: number) => {
    c.save(); c.beginPath(); c.roundRect(x, y, size, size, r); c.clip(); c.drawImage(img, x, y, size, size); c.restore()
  }
  if (logo) {
    logoAt(logo, W - P - 72, 36, 72, 18)
    c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 2; c.beginPath(); c.roundRect(W - P - 72, 36, 72, 72, 18); c.stroke()
  }
  c.fillStyle = 'rgba(255,255,255,.75)'; c.font = F(600, 22); c.fillText('PHIẾU HỌC PHÍ · ' + fmtMonth(st.month).toUpperCase(), P, 62)
  c.fillStyle = '#fff'; c.font = F(700, 40); c.fillText(fit(fam.name, W - 2 * P - 90), P, 116)
  c.fillStyle = 'rgba(255,255,255,.85)'; c.font = F(400, 22); c.fillText(fit((names.join(', ') || '') + (s.tutorName ? ` · ${s.tutorName}` : ''), W - 2 * P - 90), P, 156)

  // thẻ trắng
  const top = 170
  c.fillStyle = '#fff'
  c.beginPath(); c.roundRect(24, top, W - 48, cardH, 28); c.fill()
  let y = top + 48
  // tiêu đề cột
  c.font = F(600, 17); c.fillStyle = '#6e6e78'
  c.fillText('#', P + 8, y); c.fillText('BUỔI HỌC', P + 52, y)
  c.textAlign = 'right'; c.fillText('THÀNH TIỀN', W - P - 8, y); c.textAlign = 'left'
  y += 14
  c.strokeStyle = '#eeeef3'; c.lineWidth = 2; c.beginPath(); c.moveTo(P, y); c.lineTo(W - P, y); c.stroke()
  y += 34
  st.lines.forEach((l, i) => {
    c.font = F(500, 20); c.fillStyle = '#6e6e78'; c.fillText(String(i + 1), P + 8, y + 12)
    const tag = l.chargeId ? ' · khoản phát sinh' : l.status === 'planned' ? ' · dự kiến' : l.status === 'cancelled' ? ' · ' + (l.note || 'nghỉ') : l.status ? ' · đã dạy' : l.note ? ' · ' + l.note : ''
    c.font = F(400, 19); c.fillStyle = l.chargeId ? '#6e6e78' : l.status === 'planned' ? '#0e5a72' : l.status === 'cancelled' ? '#c2410c' : '#047857'
    c.fillText(fit((isFixedLine(l) ? fmtMonth(st.month) : `${WD[weekday(l.date)]}, ${l.date.slice(8)}/${l.date.slice(5, 7)}${l.time ? ' · ' + l.time : ''}`) + tag, W - 2 * P - 52 - 8), P + 52, y)
    c.font = F(500, 23); c.fillStyle = l.status === 'cancelled' ? '#6e6e78' : '#111'
    c.fillText(fit(l.detail ?? l.label, W - 2 * P - 52 - 170), P + 52, y + 30)
    c.font = F(600, 23); c.textAlign = 'right'; c.fillText(fmt(l.amount), W - P - 8, y + 20); c.textAlign = 'left'
    y += ROW
  })
  if (!rows) { c.font = F(400, 22); c.fillStyle = '#6e6e78'; c.fillText('Chưa có buổi nào trong tháng', P + 8, y); y += ROW }
  c.strokeStyle = '#e6e6ee'; c.lineWidth = 2; c.beginPath(); c.moveTo(P, y - 18); c.lineTo(W - P, y - 18); c.stroke()
  const line = (a: string, b: string, font: string, color = '#111') => {
    c.font = font; c.fillStyle = color; c.fillText(a, P + 8, y); c.textAlign = 'right'; c.fillText(b, W - P - 8, y); c.textAlign = 'left'; y += 44
  }
  y += 18
  const adv = fam.billing === 'advance'
  if (st.settled) line('✓ Đã thanh toán ' + settledText(st.settled), fmt(st.settled.amount), F(400, 22), '#047857')
  line(adv ? 'Học phí dự kiến tháng này' : st.settled ? 'Các buổi chưa thanh toán' : 'Cộng tháng này', fmt(st.charged), F(600, 24))
  c.font = F(400, 18); c.fillStyle = '#6e6e78'; c.fillText(countText(st.lines) || (st.lines.length ? '' : '0 buổi'), P + 8, y - 16); y += 30
  if (st.opening) line(st.opening > 0 ? 'Nợ tháng trước' : adv ? `Trừ tháng trước (${st.refunds.length ? st.refunds.length + ' buổi nghỉ' : 'thu dư'})` : 'Đã trả trước', (st.opening > 0 ? '' : '−') + fmt(Math.abs(st.opening)), F(400, 24), '#55555f')
  for (const r of st.refunds) { c.font = F(400, 19); c.fillStyle = '#6e6e78'; c.fillText(`   • trong đó nghỉ ${WD[weekday(r.date)]} ${r.date.slice(8)}/${r.date.slice(5, 7)} · ${r.label}`, P + 8, y - 10); c.textAlign = 'right'; c.fillText('−' + fmt(-r.amount), W - P - 8, y - 10); c.textAlign = 'left'; y += 34 }
  if (st.paid) line(st.settled ? 'Đã nhận thêm' : 'Đã nhận trong tháng', '−' + fmt(st.paid), F(400, 24), '#55555f')
  for (const r of close) {
    if (r.tone === 'muted') line(r.label, fmt(r.amount), F(400, 24), '#55555f')
    else { line(r.label, fmt(r.amount), F(700, 32), r.tone === 'due' ? '#d92d33' : '#047857'); y += 12 }
  }

  // QR
  y = top + cardH + 30
  if (qr) {
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(24, y, W - 48, 430, 28); c.fill()
    const q = 330
    const ratio = (qr.naturalHeight || 1) / (qr.naturalWidth || 1)
    c.drawImage(qr, (W - q) / 2, y + 20, q, q * ratio > 360 ? 360 : q * ratio)
    c.fillStyle = '#55555f'; c.font = F(500, 22); c.textAlign = 'center'
    c.fillText(`${bankName(s.bankBin)} · ${s.bankAcc} · ${s.bankHolder}`, W / 2, y + 408); c.textAlign = 'left'
    y += 460
  }
  // chân phiếu: logo nhỏ + tên app
  c.font = F(500, 18); c.fillStyle = '#6e6e78'
  const brand = 'Tạo bằng Pinlesson', bw = c.measureText(brand).width, ls = 28, gap = 10
  const bx = (W - (logo ? ls + gap : 0) - bw) / 2
  if (logo) logoAt(logo, bx, H - 28 - 20, ls, 7)
  c.fillText(brand, bx + (logo ? ls + gap : 0), H - 28)
  return new Promise((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error('Không tạo được ảnh'))), 'image/png'))
}

/** Gửi ảnh qua bảng chia sẻ của máy (Zalo, Messenger…), máy tính thì tải về */
export async function shareOrDownload(blob: Blob, name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], name, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared' } catch { return 'cancelled' }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  return 'downloaded'
}
