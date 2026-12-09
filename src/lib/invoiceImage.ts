import type { Family, Settings } from '@/data/types'
import type { Statement } from '@/lib/billing'
import { fmtMonth } from '@/lib/date'
import { fmt } from '@/lib/money'
import { bankName } from '@/lib/invoice'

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
export async function invoicePng(fam: Family, st: Statement, s: Settings, names: string[], qrUrl: string | null): Promise<Blob> {
  await document.fonts?.ready
  const W = 720, P = 48
  const qr = qrUrl ? await loadImg(qrUrl) : null
  const rows = st.lines.length
  const H = 250 + rows * 46 + 190 + (qr ? 460 : 0) + 70
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')!
  c.fillStyle = '#f4f5f9'; c.fillRect(0, 0, W, H)

  // đầu phiếu
  const g = c.createLinearGradient(0, 0, W, 200)
  g.addColorStop(0, '#6366f1'); g.addColorStop(1, '#3730a3')
  c.fillStyle = g; c.fillRect(0, 0, W, 200)
  c.fillStyle = 'rgba(255,255,255,.75)'; c.font = F(600, 22); c.fillText('PHIẾU HỌC PHÍ · ' + fmtMonth(st.month).toUpperCase(), P, 62)
  c.fillStyle = '#fff'; c.font = F(700, 40); c.fillText(fam.name, P, 116)
  c.fillStyle = 'rgba(255,255,255,.85)'; c.font = F(400, 22); c.fillText((names.join(', ') || '') + (s.tutorName ? ` · ${s.tutorName}` : ''), P, 156)

  // thẻ trắng
  const top = 170
  const cardH = 80 + rows * 46 + 170
  c.fillStyle = '#fff'
  c.beginPath(); c.roundRect(24, top, W - 48, cardH, 28); c.fill()
  let y = top + 60
  c.font = F(400, 24)
  for (const l of st.lines) {
    c.fillStyle = '#8a8a95'; c.fillText(`${l.date.slice(8)}/${l.date.slice(5, 7)}`, P + 8, y)
    c.fillStyle = '#111'
    const label = l.label.length > 30 ? l.label.slice(0, 29) + '…' : l.label
    c.fillText(label, P + 100, y)
    c.textAlign = 'right'; c.fillText(fmt(l.amount), W - P - 8, y); c.textAlign = 'left'
    y += 46
  }
  if (!rows) { c.fillStyle = '#8a8a95'; c.fillText('Chưa có buổi nào trong tháng', P + 8, y); y += 46 }
  c.strokeStyle = '#e6e6ee'; c.lineWidth = 2; c.beginPath(); c.moveTo(P, y - 18); c.lineTo(W - P, y - 18); c.stroke()
  const line = (a: string, b: string, font: string, color = '#111') => {
    c.font = font; c.fillStyle = color; c.fillText(a, P + 8, y); c.textAlign = 'right'; c.fillText(b, W - P - 8, y); c.textAlign = 'left'; y += 44
  }
  y += 18
  const adv = fam.billing === 'advance'
  line(adv ? 'Học phí dự kiến tháng này' : 'Cộng tháng này', fmt(st.charged), F(600, 24))
  if (st.opening) line(st.opening > 0 ? 'Nợ tháng trước' : adv ? `Trừ tháng trước (${st.refunds.length ? st.refunds.length + ' buổi nghỉ' : 'thu dư'})` : 'Đã trả trước', (st.opening > 0 ? '' : '−') + fmt(Math.abs(st.opening)), F(400, 24), '#55555f')
  if (st.paid) line('Đã nhận trong tháng', '−' + fmt(st.paid), F(400, 24), '#55555f')
  line(st.closing > 0 ? 'Cần thanh toán' : st.closing < 0 ? 'Dư sang tháng sau' : 'Đã thanh toán đủ', fmt(Math.abs(st.closing)), F(700, 32), st.closing > 0 ? '#e5484d' : '#0e9f6e')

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
  c.fillStyle = '#9a9aa5'; c.font = F(400, 18); c.textAlign = 'center'; c.fillText('Tạo bằng Pinlesson', W / 2, H - 28)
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
