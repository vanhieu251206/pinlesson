import type { CancelPolicy, CancelReason, DB, Family, Session } from '@/data/types'
import { at, monthOf } from '@/lib/date'

/* ---------------- Chính sách nghỉ ---------------- */

export const REASON_LABEL: Record<CancelReason, string> = {
  parent_notice: 'Phụ huynh báo trước',
  parent_late: 'Nghỉ đột xuất / báo muộn',
  tutor: 'Gia sư xin nghỉ',
  holiday: 'Nghỉ lễ, Tết, thi',
}

/** Kết quả áp chính sách: thu bao nhiêu % và có nợ dạy bù không */
export function policyOutcome(p: CancelPolicy, reason: CancelReason): { pct: number; owesMakeup: boolean } {
  switch (reason) {
    case 'parent_notice': return { pct: 0, owesMakeup: p.makeupOnNotice }
    case 'parent_late': return { pct: p.lateChargePct, owesMakeup: false }
    case 'tutor': return { pct: 0, owesMakeup: true }
    case 'holiday': return { pct: 0, owesMakeup: false }
  }
}

/** Phụ huynh báo lúc `now` cho buổi bắt đầu `date start`: báo trước hay đột xuất? */
export function noticeReason(p: CancelPolicy, date: string, start: string, now = new Date()): CancelReason {
  const hours = (at(date, start).getTime() - now.getTime()) / 3_600_000
  return hours >= p.noticeHours ? 'parent_notice' : 'parent_late'
}

export const pctOf = (fee: number, pct: number) => Math.round((fee * pct) / 100 / 1000) * 1000

/** Tổng học phí của cả buổi nếu học đủ */
export const fullFee = (s: Session) => s.attendees.reduce((t, a) => t + a.fee, 0)

/* ---------------- Tiền phát sinh ---------------- */

/** Tiền phát sinh của 1 buổi (theo buổi) */
export function sessionCharge(s: Session): number {
  if (s.status === 'done') return s.attendees.reduce((t, a) => t + (a.present ? a.fee : a.absentFee || 0), 0)
  if (s.status === 'cancelled') return s.cancelFee || 0
  return 0
}

export interface Line { date: string; label: string; amount: number; sessionId?: string }

/** Các dòng phát sinh của 1 nhà trong 1 tháng */
export function monthLines(db: Pick<DB, 'sessions' | 'students'>, fam: Family, month: string): Line[] {
  const ss = db.sessions
    .filter((s) => s.familyId === fam.id && monthOf(s.date) === month && s.status !== 'planned')
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  const nameOf = (id: string) => db.students.find((x) => x.id === id)?.name || '?'
  const lines: Line[] = []
  if (fam.billing === 'monthly') {
    // Trọn tháng: 1 khoản cố định nếu tháng đó có dạy; buổi "học thêm" tính riêng
    if (ss.some((s) => s.status === 'done')) lines.push({ date: month + '-01', label: 'Học phí trọn tháng', amount: fam.monthlyFee })
    for (const s of ss) if (s.kind === 'extra' && s.status === 'done') lines.push({ date: s.date, label: 'Học thêm', amount: sessionCharge(s), sessionId: s.id })
    return lines
  }
  for (const s of ss) {
    const amt = sessionCharge(s)
    if (s.status === 'cancelled') {
      if (amt) lines.push({ date: s.date, label: 'Phí nghỉ đột xuất', amount: amt, sessionId: s.id })
      continue
    }
    const present = s.attendees.filter((a) => a.present).map((a) => nameOf(a.studentId))
    const lateAbs = s.attendees.filter((a) => !a.present && a.absentFee)
    let label = present.join(' + ') || 'Vắng'
    if (s.kind === 'makeup') label += ' (dạy bù)'
    if (s.kind === 'extra') label += ' (học thêm)'
    if (s.kind === 'trial') label += ' (học thử)'
    if (lateAbs.length) label += ` · ${lateAbs.map((a) => nameOf(a.studentId)).join(', ')} nghỉ đột xuất`
    lines.push({ date: s.date, label, amount: amt, sessionId: s.id })
  }
  return lines
}

/** Tổng phát sinh của 1 nhà theo từng tháng (mọi tháng có dữ liệu) */
export function chargesByMonth(db: Pick<DB, 'sessions' | 'students'>, fam: Family): Map<string, number> {
  const months = new Set(db.sessions.filter((s) => s.familyId === fam.id && s.status !== 'planned').map((s) => monthOf(s.date)))
  const out = new Map<string, number>()
  for (const m of months) out.set(m, monthLines(db, fam, m).reduce((t, l) => t + l.amount, 0))
  return out
}

export interface Statement {
  month: string
  opening: number // còn nợ từ trước (âm = đang trả dư)
  lines: Line[]
  charged: number
  paid: number // đã trả trong tháng
  closing: number // còn phải thu (âm = trả dư, chuyển tháng sau)
}

/** Phiếu học phí tháng của 1 nhà: nợ cũ + phát sinh − đã trả */
export function statement(db: Pick<DB, 'sessions' | 'students' | 'payments'>, fam: Family, month: string): Statement {
  const byM = chargesByMonth(db, fam)
  let before = fam.carry || 0
  for (const [m, v] of byM) if (m < month) before += v
  const pays = db.payments.filter((p) => p.familyId === fam.id)
  const paidBefore = pays.filter((p) => monthOf(p.date) < month).reduce((t, p) => t + p.amount, 0)
  const paid = pays.filter((p) => monthOf(p.date) === month).reduce((t, p) => t + p.amount, 0)
  const lines = monthLines(db, fam, month)
  const charged = lines.reduce((t, l) => t + l.amount, 0)
  const opening = before - paidBefore
  return { month, opening, lines, charged, paid, closing: opening + charged - paid }
}

/** Số dư hiện tại (mọi thời điểm): > 0 còn nợ, < 0 trả trước */
export function balance(db: Pick<DB, 'sessions' | 'students' | 'payments'>, fam: Family): number {
  let c = fam.carry || 0
  for (const v of chargesByMonth(db, fam).values()) c += v
  return c - db.payments.filter((p) => p.familyId === fam.id).reduce((t, p) => t + p.amount, 0)
}

/** Số tháng còn nợ (tính lùi: các tháng gần nhất mà tiền trả chưa phủ được) */
export function monthsOwing(db: Pick<DB, 'sessions' | 'students' | 'payments'>, fam: Family): number {
  let debt = balance(db, fam)
  if (debt <= 0) return 0
  const months = [...chargesByMonth(db, fam).entries()].sort((a, b) => b[0].localeCompare(a[0]))
  let n = 0
  for (const [, v] of months) {
    if (debt <= 0) break
    if (v > 0) { n++; debt -= v }
  }
  return n
}

/** Số buổi còn nợ dạy bù (> 0: gia sư còn nợ phụ huynh) */
export function makeupOwed(db: Pick<DB, 'sessions'> & Partial<Pick<DB, 'families'>>, familyId: string): number {
  const carry = db.families?.find((f) => f.id === familyId)?.makeupCarry || 0
  const ss = db.sessions.filter((s) => s.familyId === familyId)
  const owed = ss.filter((s) => s.status === 'cancelled' && s.owesMakeup).length
  const done = ss.filter((s) => s.kind === 'makeup' && s.status !== 'cancelled').length
  return carry + owed - done
}

/** Tổng quan tháng cho gia sư */
export function monthSummary(db: DB, month: string) {
  const ss = db.sessions.filter((s) => monthOf(s.date) === month)
  const done = ss.filter((s) => s.status === 'done')
  const earned = db.families.reduce((t, f) => t + monthLines(db, f, month).reduce((a, l) => a + l.amount, 0), 0)
  const collected = db.payments.filter((p) => monthOf(p.date) === month).reduce((t, p) => t + p.amount, 0)
  const outstanding = db.families.reduce((t, f) => t + Math.max(0, balance(db, f)), 0)
  return {
    sessions: done.length,
    minutes: done.reduce((t, s) => t + s.minutes, 0),
    cancelled: ss.filter((s) => s.status === 'cancelled').length,
    earned, collected, outstanding,
  }
}
