import type { DB, Family, Student } from '@/data/types'
import { advanceOwed, balance, monthLines, statement } from '@/lib/billing'
import { addMonths, fmtMonth, monthOf } from '@/lib/date'
import { fmt } from '@/lib/money'

type D = Pick<DB, 'sessions' | 'students' | 'payments' | 'slots'>

/* ---------------- Gói trả trước ---------------- */

/** Giá 1 buổi thường của nhà (khung lịch đầu tiên còn hiệu lực, hoặc tổng giá các bé đang học) */
export function perSessionFee(db: D, fam: Family): number {
  const slot = db.slots.find((s) => s.familyId === fam.id && !s.until)
  if (slot) return slot.members.reduce((t, m) => t + m.fee, 0)
  return db.students.filter((s) => s.familyId === fam.id && s.status === 'active').reduce((t, s) => t + s.fee, 0)
}

/** Số buổi còn lại đã đóng trước (chỉ khi đang trả dư) */
export function creditSessions(db: D, fam: Family): number {
  const bal = balance(db, fam)
  const fee = perSessionFee(db, fam)
  return bal < 0 && fee > 0 ? Math.floor(-bal / fee) : 0
}

/** Số tiền 1 gói */
export const packageAmount = (db: D, fam: Family) => (fam.packageSize || 8) * perSessionFee(db, fam)

/* ---------------- Đến hạn thu tiền ---------------- */

export interface Due { fam: Family; amount: number; why: string; level: 'soon' | 'due' | 'late' }

const lastDay = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()

/**
 * Nhà nào cần thu tiền hôm nay:
 * - gói trả trước: còn ≤ 1 buổi đã đóng → nhắc đóng gói mới
 * - thu trước đầu tháng: từ ngày 1 tới ngày chốt (mặc định 5), quá hạn thì nhắc gấp
 * - theo buổi / trọn tháng: tới ngày chốt mà còn nợ, hoặc còn nợ từ tháng trước
 */
export function dueOf(db: D, fam: Family, todayISO: string): Due | null {
  if (fam.archived && balance(db, fam, todayISO) <= 0) return null
  const bal = balance(db, fam, todayISO)
  if (fam.billing === 'package') {
    const left = creditSessions(db, fam)
    if (bal > 0) return { fam, amount: bal + packageAmount(db, fam), why: `Đã dạy quá gói, đang nợ ${fmt(bal)}`, level: 'late' }
    if (left <= 1) return { fam, amount: Math.max(0, packageAmount(db, fam) + bal), why: left ? 'Gói còn 1 buổi' : 'Đã hết gói', level: left ? 'soon' : 'due' }
    return null
  }
  if (bal <= 0) return null
  const month = monthOf(todayISO)
  const day = Number(todayISO.slice(8, 10))
  if (fam.billing === 'advance') {
    const st = statement(db, fam, month, todayISO)
    // học thêm phát sinh sau khi đã thu thì dồn sang phiếu tháng sau, không nhắc
    const owed = advanceOwed(db, fam, st)
    if (owed <= 0) return null
    const last = fam.billDay || 5
    if (st.paid > 0) return { fam, amount: owed, why: 'Phụ huynh còn trả thiếu', level: day > last ? 'late' : 'due' }
    if (day > last) return { fam, amount: owed, why: `Quá hạn thu (ngày ${last})`, level: 'late' }
    return { fam, amount: owed, why: `Thu trước ${fmtMonth(month).toLowerCase()}, hạn ngày ${last}`, level: 'due' }
  }
  const billDay = Math.min(fam.billDay || lastDay(month), lastDay(month))
  const st = statement(db, fam, month, todayISO)
  // nợ từ tháng trước chưa trả hết (đã trừ tiền trả trong tháng này)
  const oldDebt = Math.max(0, st.opening - st.paid)
  if (oldDebt > 0 && day > Math.min(billDay, 10)) return { fam, amount: bal, why: `Còn nợ từ ${fmtMonth(addMonths(month, -1)).toLowerCase()}`, level: 'late' }
  if (day >= billDay) return { fam, amount: bal, why: 'Tới ngày chốt học phí', level: 'due' }
  if (day >= billDay - 2) return { fam, amount: bal, why: `Còn ${billDay - day} ngày tới ngày chốt`, level: 'soon' }
  return null
}

/* ---------------- Tin nhắn nhắc học phí ---------------- */

export const REMIND_LABEL = ['Nhẹ nhàng', 'Nhắc lại', 'Chốt lịch'] as const

export function reminderText(level: 0 | 1 | 2, fam: Family, amount: number, monthLabel: string) {
  const who = fam.parentName || 'anh/chị'
  if (level === 0) return `Dạ em chào ${who} ạ. Em gửi ${who} học phí ${monthLabel} là ${fmt(amount)}. ${who[0].toUpperCase() + who.slice(1)} tiện lúc nào thì chuyển giúp em nhé, em cảm ơn ạ!`
  if (level === 1) return `Dạ em chào ${who}, em nhắc nhẹ học phí ${monthLabel} là ${fmt(amount)} ạ. Chắc ${who} bận nên chưa để ý, ${who} xem giúp em khi rảnh nhé. Em cảm ơn ạ!`
  return `Dạ em chào ${who}. Học phí ${monthLabel} hiện còn ${fmt(amount)} ạ. ${who[0].toUpperCase() + who.slice(1)} cho em xin lịch thanh toán cụ thể để em sắp xếp được không ạ? Em cảm ơn ${who} nhiều!`
}

/* ---------------- Báo cáo tháng cho phụ huynh ---------------- */

export const QUICK_TAGS = ['Tiến bộ', 'Làm bài tốt', 'Tập trung', 'Mất tập trung', 'Cần ôn lại', 'Hay quên công thức'] as const

export function monthReport(db: D, st: Student, month: string) {
  const ss = db.sessions
    .filter((s) => s.familyId === st.familyId && monthOf(s.date) === month && s.attendees.some((a) => a.studentId === st.id))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  const mine = ss.map((s) => ({ s, a: s.attendees.find((a) => a.studentId === st.id)! }))
  const attended = mine.filter(({ s, a }) => s.status === 'done' && a.present)
  const absent = mine.filter(({ s, a }) => (s.status === 'done' && !a.present) || s.status === 'cancelled').length
  const hw = attended.map(({ a }) => a.hwDone).filter(Boolean)
  const tagCount = new Map<string, number>()
  for (const { a } of attended) for (const t of a.tags || []) tagCount.set(t, (tagCount.get(t) || 0) + 1)
  const topics = [...new Set(attended.map(({ a }) => a.taught?.trim()).filter(Boolean))] as string[]
  const notes = attended.map(({ a }) => a.note?.trim()).filter(Boolean) as string[]
  return {
    attended: attended.length, absent, minutes: attended.reduce((t, x) => t + x.s.minutes, 0),
    hwDone: hw.filter((h) => h === 'done').length, hwTotal: hw.length,
    tags: [...tagCount.entries()].sort((a, b) => b[1] - a[1]), topics, notes,
  }
}

export function reportText(db: D, fam: Family, st: Student, month: string) {
  const r = monthReport(db, st, month)
  const L = [`Dạ em gửi ${fam.parentName || 'anh/chị'} nhận xét ${fmtMonth(month).toLowerCase()} của ${st.name}${st.subject ? ` (môn ${st.subject})` : ''} ạ:`]
  L.push(`• Số buổi học: ${r.attended}${r.absent ? ` (nghỉ ${r.absent} buổi)` : ''}`)
  if (r.hwTotal) L.push(`• Bài tập về nhà: làm đủ ${r.hwDone}/${r.hwTotal} lần`)
  if (r.topics.length) L.push(`• Nội dung đã học: ${r.topics.slice(-8).join('; ')}`)
  const good = r.tags.filter(([t]) => ['Tiến bộ', 'Làm bài tốt', 'Tập trung'].includes(t)).map(([t]) => t.toLowerCase())
  const weak = r.tags.filter(([t]) => !['Tiến bộ', 'Làm bài tốt', 'Tập trung'].includes(t)).map(([t]) => t.toLowerCase())
  if (good.length) L.push(`• Điểm tốt: ${good.join(', ')}`)
  if (weak.length) L.push(`• Cần cố gắng: ${weak.join(', ')}`)
  if (r.notes.length) L.push(`• Ghi chú: ${r.notes.slice(-3).join('. ')}`)
  L.push('Em sẽ tiếp tục theo sát bé. Em cảm ơn ạ!')
  return L.join('\n')
}

/* ---------------- Thống kê ---------------- */

export interface MonthStat { month: string; earned: number; collected: number; minutes: number; sessions: number; cancelled: number }

export function monthSeries(db: DB, endMonth: string, n = 6): MonthStat[] {
  const out: MonthStat[] = []
  for (let i = n - 1; i >= 0; i--) {
    const m = addMonths(endMonth, -i)
    const ss = db.sessions.filter((s) => monthOf(s.date) === m)
    const done = ss.filter((s) => s.status === 'done')
    out.push({
      month: m,
      earned: db.families.reduce((t, f) => t + monthLines(db, f, m).reduce((a, l) => a + l.amount, 0), 0),
      collected: db.payments.filter((p) => monthOf(p.date) === m).reduce((t, p) => t + p.amount, 0),
      minutes: done.reduce((t, s) => t + s.minutes, 0),
      sessions: done.length,
      cancelled: ss.filter((s) => s.status === 'cancelled').length,
    })
  }
  return out
}

/** Tỷ lệ nghỉ theo nhà (buổi nghỉ / buổi đã chốt) trong khoảng ngày */
export function cancelRates(db: DB, from: string, to: string) {
  return db.families.map((f) => {
    const ss = db.sessions.filter((s) => s.familyId === f.id && s.date >= from && s.date <= to && s.status !== 'planned')
    const c = ss.filter((s) => s.status === 'cancelled')
    const lost = c.reduce((t, s) => t + (s.attendees.reduce((a, x) => a + x.fee, 0) - (s.cancelFee || 0)), 0)
    return { fam: f, total: ss.length, cancelled: c.length, late: c.filter((s) => s.cancelReason === 'parent_late').length, lost }
  }).filter((r) => r.total > 0).sort((a, b) => b.cancelled / b.total - a.cancelled / a.total)
}

