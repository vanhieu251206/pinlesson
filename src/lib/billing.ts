import type { CancelPolicy, CancelReason, DB, Family, Session } from '@/data/types'
import { addDays, addMonths, at, monthOf, today } from '@/lib/date'
import { missingSessions } from '@/lib/schedule'
import { famKey, groupBy, memo } from '@/lib/memo'

/* ---------------- Chỉ mục (cache theo phiên bản dữ liệu, xem lib/memo) ---------------- */

const NONE: never[] = []
type HasFam = { familyId: string; date: string }
/** Buổi / khoản trả / khoản phát sinh của 1 nhà (thay cho filter cả mảng mỗi lần) */
const ofFam = <T extends HasFam>(arr: readonly T[], famId: string): T[] => groupBy(arr, 'fam', (x) => x.familyId).get(famId) ?? NONE
/** … của 1 nhà trong 1 tháng */
const ofFamMonth = <T extends HasFam>(arr: readonly T[], famId: string, month: string): T[] =>
  groupBy(ofFam(arr, famId), 'month', (x) => monthOf(x.date)).get(month) ?? NONE
/** Tên học sinh theo id: O(1) thay vì find */
const namer = (students: DB['students']) => {
  const m = groupBy(students, 'id', (x) => x.id)
  return (id: string) => m.get(id)?.[0]?.name || '?'
}
/** Buổi theo lịch cố định chưa sinh trong [from, to], gom theo nhà (tính 1 lần cho mọi nhà) */
const missingByFam = (db: DB, from: string, to: string) =>
  memo(db, `miss|${from}|${to}`, () => groupBy(missingSessions(db, from, to, () => 'v'), 'fam', (x) => x.familyId))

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

export type LineStatus = 'done' | 'planned' | 'cancelled'
/** 1 dòng trên phiếu (như 1 dòng hoá đơn). detail: giá từng bé khi học chung, vd "Minh 180k + Na 120k" */
export interface Line { date: string; label: string; amount: number; sessionId?: string; chargeId?: string; time?: string; status?: LineStatus; detail?: string; note?: string }

/** Dòng phí cố định (trọn tháng): không gắn với 1 ngày cụ thể */
export const isFixedLine = (l: Line) => !l.status && !l.sessionId && !l.chargeId

/** "14 buổi · 5 đã dạy · 8 dự kiến · 1 nghỉ" */
export function countText(lines: Line[]) {
  const n = (x: LineStatus) => lines.filter((l) => l.status === x).length
  const parts = [n('done') && `${n('done')} đã dạy`, n('planned') && `${n('planned')} dự kiến`, n('cancelled') && `${n('cancelled')} nghỉ`].filter(Boolean)
  const total = lines.filter((l) => l.status).length
  return total ? `${total} buổi` + (parts.length > 1 ? ' · ' + parts.join(' · ') : '') : ''
}

/** " · Toán" khi buổi có ghi môn */
const subj = (s: Session) => (s.subject ? ' · ' + s.subject : '')
const kShort = (n: number) => (n % 1000 === 0 ? n / 1000 + 'k' : n.toLocaleString('vi-VN'))
/** Giá từng bé có mặt (chỉ ghi khi buổi có từ 2 bé) */
function kidDetail(s: Session, nameOf: (id: string) => string, all = false) {
  const xs = s.attendees.filter((a) => all || a.present)
  return xs.length > 1 ? xs.map((a) => `${nameOf(a.studentId)} ${kShort(a.fee)}`).join(' + ') : undefined
}

/** Các dòng phát sinh của 1 nhà trong 1 tháng */
export function monthLines(db: Pick<DB, 'sessions' | 'students'>, fam: Family, month: string): Line[] {
  const ss = ofFamMonth(db.sessions, fam.id, month)
    .filter((s) => s.status !== 'planned')
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  const nameOf = namer(db.students)
  const lines: Line[] = []
  if (fam.billing === 'monthly') {
    // Trọn tháng: 1 khoản cố định nếu tháng đó có dạy; buổi "học thêm" tính riêng
    // chỉ thu phí tháng khi có buổi trong lịch (tháng chỉ có buổi học thêm thì không tính trọn tháng)
    const taught = ss.filter((s) => s.status === 'done' && s.kind !== 'extra').length
    if (taught) lines.push({ date: month + '-01', label: 'Học phí trọn tháng', amount: fam.monthlyFee, note: `${taught} buổi đã dạy` })
    for (const s of ss) if (s.kind === 'extra' && s.status === 'done') lines.push({ date: s.date, label: 'Học thêm', amount: sessionCharge(s), sessionId: s.id })
    return lines
  }
  for (const s of ss) {
    const amt = sessionCharge(s)
    if (s.status === 'cancelled') {
      if (amt) lines.push({ date: s.date, time: s.start, status: 'cancelled', label: 'Phí nghỉ đột xuất', amount: amt, sessionId: s.id })
      continue
    }
    const present = s.attendees.filter((a) => a.present).map((a) => nameOf(a.studentId))
    const lateAbs = s.attendees.filter((a) => !a.present && a.absentFee)
    let label = (present.join(' + ') || 'Vắng') + subj(s)
    if (s.kind === 'makeup') label += ' (dạy bù)'
    if (s.kind === 'extra') label += ' (học thêm)'
    if (s.kind === 'trial') label += ' (học thử)'
    if (lateAbs.length) label += ` · ${lateAbs.map((a) => nameOf(a.studentId)).join(', ')} nghỉ đột xuất`
    lines.push({ date: s.date, time: s.start, status: 'done', label, amount: amt, sessionId: s.id, detail: kidDetail(s, nameOf) })
  }
  return lines
}

/** DB tối thiểu để tính tiền. Có slots + families thì tính được cả buổi chưa sinh (thu trước theo lịch). */
type BDB = Pick<DB, 'sessions' | 'students' | 'payments'> & Partial<Pick<DB, 'slots' | 'families' | 'settings' | 'charges'>>

/**
 * Thu trước đầu tháng: các buổi của tháng tính theo dự kiến.
 * - Buổi chưa dạy (kể cả chưa sinh từ lịch cố định, từ hôm nay trở đi): tính đủ giá, gộp 1 dòng "dự kiến".
 * - Buổi đã dạy: giá thật. Buổi nghỉ: theo chính sách (thường 0đ) → phần chênh tự trừ vào tháng sau.
 */
export function advanceLines(db: BDB, fam: Family, month: string, asOf = today()): Line[] {
  let ss = ofFamMonth(db.sessions, fam.id, month)
  if (db.slots && db.families) {
    const from = month + '-01' > asOf ? month + '-01' : asOf
    const to = addDays(addMonths(month, 1) + '-01', -1)
    if (from <= to) ss = ss.concat(missingByFam(db as DB, from, to).get(fam.id) ?? NONE)
  }
  ss = [...ss].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  const nameOf = namer(db.students)
  const kinds = (x: Session) => subj(x) + (x.kind === 'makeup' ? ' (dạy bù)' : x.kind === 'extra' ? ' (học thêm)' : x.kind === 'trial' ? ' (học thử)' : '')
  return ss.map((x): Line => {
    const base = { date: x.date, time: x.start, sessionId: x.id.length > 1 ? x.id : undefined }
    if (x.status === 'planned') {
      return { ...base, status: 'planned', label: x.attendees.map((a) => nameOf(a.studentId)).join(' + ') + kinds(x), amount: fullFee(x), detail: kidDetail(x, nameOf, true) }
    }
    const amt = sessionCharge(x)
    if (x.status === 'cancelled') {
      return { ...base, status: 'cancelled', label: x.attendees.map((a) => nameOf(a.studentId)).join(' + ') + subj(x), amount: amt,
        note: amt ? 'nghỉ đột xuất, vẫn tính phí' : 'nghỉ, không tính' }
    }
    const present = x.attendees.filter((a) => a.present).map((a) => nameOf(a.studentId))
    const absent = x.attendees.filter((a) => !a.present).map((a) => nameOf(a.studentId))
    return { ...base, status: 'done', label: (present.join(' + ') || 'Vắng') + kinds(x), amount: amt, detail: kidDetail(x, nameOf),
      note: absent.length ? `${absent.join(', ')} vắng` : undefined }
  })
}

/** Khoản phát sinh ngoài học phí (in đề cương, mua đồ hộ…) của 1 nhà trong 1 tháng */
export function chargeLines(db: Partial<Pick<DB, 'charges'>>, fam: Family, month: string): Line[] {
  return [...ofFamMonth(db.charges ?? NONE, fam.id, month)]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => ({ date: c.date, label: c.label, amount: c.amount, chargeId: c.id }))
}

/** Mọi dòng trên phiếu: buổi học + khoản phát sinh. (Thu nhập dạy chỉ tính monthLines, không gồm khoản phát sinh.) */
const linesOf = (db: BDB, fam: Family, month: string, asOf?: string) =>
  (fam.billing === 'advance' ? advanceLines(db, fam, month, asOf) : monthLines(db, fam, month)).concat(chargeLines(db, fam, month))

/** Tổng phát sinh của 1 nhà theo từng tháng (mọi tháng có dữ liệu) */
export function chargesByMonth(db: BDB, fam: Family, asOf?: string): Map<string, number> {
  const k = famKey(db, fam)
  return k ? memo(db, `cbm|${k}|${asOf ?? today()}`, () => chargesByMonthRaw(db, fam, asOf)) : chargesByMonthRaw(db, fam, asOf)
}
function chargesByMonthRaw(db: BDB, fam: Family, asOf?: string): Map<string, number> {
  const adv = fam.billing === 'advance'
  const months = new Set<string>()
  for (const s of ofFam(db.sessions, fam.id)) if (adv || s.status !== 'planned') months.add(monthOf(s.date))
  for (const c of ofFam(db.charges ?? NONE, fam.id)) months.add(monthOf(c.date))
  const out = new Map<string, number>()
  for (const m of months) out.set(m, linesOf(db, fam, m, asOf).reduce((t, l) => t + l.amount, 0))
  return out
}

/** Thu trước: các buổi tháng trước đã thu tiền nhưng không dạy (để giải thích phần trừ trên phiếu) */
export function refundLines(db: BDB, fam: Family, month: string): Line[] {
  if (fam.billing !== 'advance') return []
  const prev = addMonths(month, -1)
  return ofFamMonth(db.sessions, fam.id, prev)
    .filter((s) => s.status === 'cancelled' && fullFee(s) > sessionCharge(s))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => ({ date: s.date, time: s.start, label: s.cancelReason ? REASON_LABEL[s.cancelReason] : 'Nghỉ', amount: -(fullFee(s) - sessionCharge(s)), sessionId: s.id }))
}

export interface Statement {
  month: string
  opening: number // còn nợ từ trước (âm = đang trả dư)
  lines: Line[]
  charged: number
  paid: number // đã trả trong tháng
  closing: number // còn phải thu (âm = trả dư, chuyển tháng sau)
  /** Thu trước: buổi tháng trước đã thu nhưng nghỉ (số âm), đã gộp trong opening */
  refunds: Line[]
}

/** Phiếu học phí tháng của 1 nhà: nợ cũ + phát sinh − đã trả */
export function statement(db: BDB, fam: Family, month: string, asOf?: string): Statement {
  const k = famKey(db, fam)
  return k ? memo(db, `st|${k}|${month}|${asOf ?? today()}`, () => statementRaw(db, fam, month, asOf)) : statementRaw(db, fam, month, asOf)
}
function statementRaw(db: BDB, fam: Family, month: string, asOf?: string): Statement {
  const byM = chargesByMonth(db, fam, asOf)
  let before = fam.carry || 0
  for (const [m, v] of byM) if (m < month) before += v
  const pays = ofFam(db.payments, fam.id)
  const paidBefore = pays.filter((p) => monthOf(p.date) < month).reduce((t, p) => t + p.amount, 0)
  const paid = pays.filter((p) => monthOf(p.date) === month).reduce((t, p) => t + p.amount, 0)
  const lines = linesOf(db, fam, month, asOf)
  const charged = lines.reduce((t, l) => t + l.amount, 0)
  const opening = before - paidBefore
  return { month, opening, lines, charged, paid, closing: opening + charged - paid, refunds: refundLines(db, fam, month) }
}

/** Các dòng trên phiếu đã được tiền nhận (trong tháng + trả dư từ trước) phủ đủ: gộp lại khi gửi phiếu */
export interface Settled { lines: Line[]; amount: number; from: string; to: string }
export type InvoiceView = Statement & { settled?: Settled }

const lineKey = (l: Line) => l.date + (l.time || '')

/**
 * Theo buổi, thu theo đợt (vd 2 tuần/lần): tiền đã nhận trừ dần vào các dòng cũ nhất.
 * Dòng đã trả đủ không liệt kê lại trên phiếu gửi phụ huynh, chỉ còn 1 dòng tóm tắt.
 * Số "Cần thanh toán" không đổi. Thu trước / trọn gói / trọn tháng giữ nguyên.
 */
export function invoiceView(fam: Family, st: Statement): InvoiceView {
  if (fam.billing !== 'per_session' || st.closing <= 0) return st
  // chỉ dùng tiền thực nhận trong tháng (trả nợ cũ trước); tiền dư từ trước giữ nguyên dòng "Đã trả trước"
  let avail = st.paid - Math.max(0, st.opening)
  if (avail <= 0) return st
  const sorted = [...st.lines].sort((a, b) => lineKey(a).localeCompare(lineKey(b)))
  const done: Line[] = []
  for (const l of sorted) {
    if (l.amount > avail) break
    avail -= l.amount
    done.push(l)
  }
  const amount = done.reduce((t, l) => t + l.amount, 0)
  if (!done.length || !amount) return st
  const set = new Set(done)
  return {
    ...st,
    lines: st.lines.filter((l) => !set.has(l)),
    charged: st.charged - amount,
    paid: st.paid - amount,
    settled: { lines: done, amount, from: done[0].date, to: done[done.length - 1].date },
  }
}

/** "4 buổi (08/12–15/12)" */
export function settledText(s: Settled) {
  const d = (x: string) => `${x.slice(8, 10)}/${x.slice(5, 7)}`
  const n = s.lines.filter((l) => l.status).length
  const k = s.lines.length - n
  const what = [n && `${n} buổi`, k && `${k} khoản`].filter(Boolean).join(' + ')
  return `${what} (${s.from === s.to ? d(s.from) : `${d(s.from)}–${d(s.to)}`})`
}

/**
 * Thu trước: số còn phải thu NGAY trong tháng. Buổi ngoài lịch (học thêm, dạy bù, học thử) phát sinh
 * sau lần nhận tiền cuối thì để dồn sang phiếu tháng sau; trả thiếu thì vẫn phải thu.
 */
export function advanceOwed(db: BDB, fam: Family, st: Statement): number {
  if (st.closing <= 0) return 0
  const pays = ofFamMonth(db.payments, fam.id, st.month)
  if (!pays.length) return st.closing
  const last = pays.reduce((m, p) => (p.date > m ? p.date : m), '')
  const added = ofFamMonth(db.sessions, fam.id, st.month)
    .filter((s) => s.kind !== 'regular' && s.date >= last)
    .reduce((t, s) => t + sessionCharge(s), 0)
    + ofFamMonth(db.charges ?? NONE, fam.id, st.month).filter((c) => c.date >= last).reduce((t, c) => t + c.amount, 0)
  return Math.max(0, st.closing - added)
}

/** Số dư hiện tại (mọi thời điểm): > 0 còn nợ, < 0 trả trước */
export function balance(db: BDB, fam: Family, asOf = today()): number {
  const k = famKey(db, fam)
  return k ? memo(db, `bal|${k}|${asOf}`, () => balanceRaw(db, fam, asOf)) : balanceRaw(db, fam, asOf)
}
function balanceRaw(db: BDB, fam: Family, asOf: string): number {
  // thu trước: số còn phải thu tính tới hết tháng hiện tại (tháng sau chưa tới kỳ thu)
  if (fam.billing === 'advance') {
    const st = statement(db, fam, monthOf(asOf), asOf)
    return st.closing - ofFam(db.payments, fam.id).filter((p) => monthOf(p.date) > st.month).reduce((t, p) => t + p.amount, 0)
  }
  let c = fam.carry || 0
  for (const v of chargesByMonth(db, fam).values()) c += v
  return c - ofFam(db.payments, fam.id).reduce((t, p) => t + p.amount, 0)
}

/** Số tháng còn nợ (tính lùi: các tháng gần nhất mà tiền trả chưa phủ được) */
export function monthsOwing(db: BDB, fam: Family): number {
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
  const ss = ofFam(db.sessions, familyId)
  const owed = ss.filter((s) => s.status === 'cancelled' && s.owesMakeup).length
  const done = ss.filter((s) => s.kind === 'makeup' && s.status !== 'cancelled').length
  return carry + owed - done
}

/** Tổng quan tháng cho gia sư */
export function monthSummary(db: DB, month: string) {
  return memo(db, `sum|${month}|${today()}`, () => monthSummaryRaw(db, month))
}
function monthSummaryRaw(db: DB, month: string) {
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
