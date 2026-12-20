import type { Family, Settings } from '@/data/types'
import { type Statement, countText, invoiceView, settledText } from '@/lib/billing'
import { WD, fmtMonth, weekday } from '@/lib/date'
import { fmt } from '@/lib/money'

export const BANKS: { bin: string; name: string }[] = [
  { bin: '970436', name: 'Vietcombank' }, { bin: '970415', name: 'VietinBank' }, { bin: '970418', name: 'BIDV' },
  { bin: '970405', name: 'Agribank' }, { bin: '970407', name: 'Techcombank' }, { bin: '970422', name: 'MB Bank' },
  { bin: '970416', name: 'ACB' }, { bin: '970432', name: 'VPBank' }, { bin: '970423', name: 'TPBank' },
  { bin: '970403', name: 'Sacombank' }, { bin: '970437', name: 'HDBank' }, { bin: '970441', name: 'VIB' },
  { bin: '970443', name: 'SHB' }, { bin: '970426', name: 'MSB' }, { bin: '970448', name: 'OCB' },
  { bin: '970440', name: 'SeABank' }, { bin: '970449', name: 'LPBank' }, { bin: '970431', name: 'Eximbank' },
]
export const bankName = (bin?: string) => BANKS.find((b) => b.bin === bin)?.name || ''

export function vietQrUrl(bin: string, acc: string, holder: string, amount: number, info: string) {
  const q = new URLSearchParams()
  if (amount > 0) q.set('amount', String(amount))
  if (info) q.set('addInfo', info)
  if (holder) q.set('accountName', holder)
  return `https://img.vietqr.io/image/${bin}-${encodeURIComponent(acc)}-compact2.svg?${q}`
}

/** Bỏ dấu, giữ chữ số: nội dung chuyển khoản an toàn cho mọi ngân hàng */
export function transferNote(fam: Family, month: string) {
  const name = fam.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  return `HP T${Number(month.slice(5, 7))} ${name}`.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 50)
}

/** Tin nhắn gửi phụ huynh qua Zalo */
export function invoiceText(fam: Family, full: Statement, s: Settings, studentNames: string[]) {
  const st = invoiceView(fam, full)
  const L: string[] = []
  L.push(`Dạ em gửi ${fam.parentName ? fam.parentName : 'anh/chị'} học phí ${fmtMonth(st.month).toLowerCase()} của ${studentNames.join(' và ') || 'bé'} ạ:`)
  st.lines.forEach((l, i) => {
    const tag = l.status === 'planned' ? ' (dự kiến)' : l.status === 'cancelled' ? ` (${l.note || 'nghỉ'})` : ''
    L.push(`${i + 1}. ${WD[weekday(l.date)]} ${l.date.slice(8, 10)}/${l.date.slice(5, 7)}${l.time ? ' ' + l.time : ''} · ${l.detail ?? l.label}: ${fmt(l.amount)}${tag}`)
  })
  L.push('─────────')
  if (st.settled) L.push(`✓ Đã thanh toán ${settledText(st.settled)}: ${fmt(st.settled.amount)}`)
  L.push(`${fam.billing === 'advance' ? 'Học phí dự kiến tháng này' : st.settled ? 'Các buổi chưa thanh toán' : 'Cộng tháng này'} (${countText(st.lines) || '0 buổi'}): ${fmt(st.charged)}`)
  if (st.opening > 0) L.push(`Tháng trước còn: ${fmt(st.opening)}`)
  if (st.opening < 0) L.push(fam.billing === 'advance' ? `Trừ tiền tháng trước đã thu dư: −${fmt(-st.opening)}` : `Đã trả trước: −${fmt(-st.opening)}`)
  for (const r of st.refunds) L.push(`   (nghỉ ${r.date.slice(8, 10)}/${r.date.slice(5, 7)}: ${fmt(-r.amount)})`)
  if (st.paid) L.push(`${st.settled ? 'Đã nhận thêm' : 'Đã nhận trong tháng'}: −${fmt(st.paid)}`)
  L.push(st.closing > 0 ? `👉 Cần thanh toán: ${fmt(st.closing)}` : st.closing < 0 ? `Dư ${fmt(-st.closing)}, em trừ vào tháng sau ạ.` : 'Đã thanh toán đủ, em cảm ơn ạ!')
  if (st.closing > 0 && s.bankAcc) L.push(`STK: ${s.bankAcc} - ${bankName(s.bankBin)} - ${s.bankHolder}\nNội dung: ${transferNote(fam, st.month)}`)
  L.push('Em cảm ơn ạ!')
  return L.join('\n')
}
