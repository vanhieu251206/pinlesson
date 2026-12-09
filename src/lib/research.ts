/**
 * Số liệu nghiên cứu (tab Nghiên cứu ở trang Quản trị), tính từ dữ liệu đã bỏ thông tin nhận diện (hàm SQL admin_research).
 * Mọi con số đều là tổng hợp nhiều gia sư; không có tên, SĐT, địa chỉ.
 */

export interface RFam { id: string; billing: string; archived: boolean; located: boolean; notice?: number; late?: number; makeup?: boolean; packageSize?: number; monthlyFee?: number }
export interface RStudent { fid: string; grade?: string; subject?: string; fee?: number; status?: string }
export interface RSlot { fid: string; weekday: number; start: string; minutes: number; members: number; active: boolean }
export interface RAtt { present?: boolean; fee?: number; absentFee?: number; log?: boolean; hw?: string | null; tags?: number }
export interface RSession { fid: string; date: string; start: string; minutes: number; kind: string; status: string; reason?: string | null; owes?: boolean; cancelFee?: number | null; checkin?: string | null; att: RAtt[] }
export interface RPayment { fid: string; date: string; amount: number; method?: string }
export interface RTutor { bank: boolean; families: RFam[]; students: RStudent[]; slots: RSlot[]; sessions: RSession[]; payments: RPayment[] }
export interface RCell { lat: number; lng: number; families: number; tutors: number }
export interface RRaw { tutors: RTutor[]; cells: RCell[] }

/* ---------- tiện ích thống kê ---------- */
export const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0)
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const count = <T,>(xs: T[], key: (x: T) => string | number | undefined | null) => {
  const m = new Map<string, number>()
  for (const x of xs) { const k = key(x); if (k == null || k === '') continue; m.set(String(k), (m.get(String(k)) ?? 0) + 1) }
  return [...m.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n)
}

/** "lớp 8", "Lớp 08", "8" → "Lớp 8"; "toán ", "TOÁN" → "Toán" */
export function normGrade(g?: string) {
  if (!g) return ''
  const n = g.match(/\d+/)?.[0]
  return n ? `Lớp ${Number(n)}` : g.trim().replace(/^./, (c) => c.toUpperCase())
}
export function normSubject(s?: string) {
  if (!s) return ''
  const t = s.trim().toLowerCase().replace(/\s+/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

const charge = (s: RSession) =>
  s.status === 'done' ? s.att.reduce((t, a) => t + (a.present ? a.fee ?? 0 : a.absentFee ?? 0), 0)
    : s.status === 'cancelled' ? s.cancelFee ?? 0 : 0

export const REASON: Record<string, string> = { parent_notice: 'Phụ huynh báo trước', parent_late: 'Nghỉ đột xuất', tutor: 'Gia sư xin nghỉ', holiday: 'Lễ, Tết, thi' }
export const BILLING: Record<string, string> = { advance: 'Thu trước đầu tháng', per_session: 'Theo buổi, thu cuối kỳ', package: 'Gói trả trước', monthly: 'Trọn tháng' }

export function research(raw: RRaw, todayISO = new Date().toISOString().slice(0, 10)) {
  const T = raw.tutors
  const fams = T.flatMap((t) => t.families.filter((f) => !f.archived))
  const studs = T.flatMap((t) => { const live = new Set(t.families.filter((f) => !f.archived).map((f) => f.id)); return t.students.filter((s) => s.status !== 'stopped' && live.has(s.fid)) })
  const slots = T.flatMap((t) => t.slots.filter((s) => s.active))
  const sess = T.flatMap((t) => t.sessions)
  const past = sess.filter((s) => s.date <= todayISO)

  /* ---- Thị trường: học phí theo lớp × môn ---- */
  const groups = new Map<string, { grade: string; subject: string; fees: number[]; tutors: Set<number> }>()
  T.forEach((t, ti) => {
    const live = new Set(t.families.filter((f) => !f.archived).map((f) => f.id))
    for (const s of t.students) {
      if (s.status === 'stopped' || !live.has(s.fid) || !s.fee) continue
      const grade = normGrade(s.grade) || '(chưa ghi lớp)', subject = normSubject(s.subject) || '(chưa ghi môn)'
      const k = grade + '|' + subject
      const g = groups.get(k) ?? { grade, subject, fees: [], tutors: new Set() }
      g.fees.push(s.fee); g.tutors.add(ti); groups.set(k, g)
    }
  })
  const feeTable = [...groups.values()]
    .map((g) => ({ grade: g.grade, subject: g.subject, students: g.fees.length, tutors: g.tutors.size, median: median(g.fees), avg: avg(g.fees), min: Math.min(...g.fees), max: Math.max(...g.fees) }))
    .sort((a, b) => b.students - a.students || a.grade.localeCompare(b.grade, 'vi', { numeric: true }))
  const allFees = studs.map((s) => s.fee ?? 0).filter(Boolean)

  /* ---- Lịch: thứ × giờ, thời lượng, số buổi/tuần ---- */
  const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0)) // [thứ 0=CN..6][giờ]
  for (const s of slots) heat[s.weekday][Number(s.start.slice(0, 2))]++
  const durations = count(slots, (s) => s.minutes).map((x) => ({ minutes: Number(x.k), n: x.n })).sort((a, b) => a.minutes - b.minutes)
  // đếm trong phạm vi từng gia sư (mã nhà chỉ duy nhất trong dữ liệu của 1 gia sư)
  const perTutorFam = T.flatMap((t) => t.families.filter((f) => !f.archived).map((f) => ({
    slots: t.slots.filter((s) => s.active && s.fid === f.id).length,
    kids: t.students.filter((s) => s.status !== 'stopped' && s.fid === f.id).length,
  })))
  const perWeek = count(perTutorFam, (f) => f.slots || undefined).map((x) => ({ k: Number(x.k), n: x.n })).sort((a, b) => a.k - b.k)
  const kidsPerFam = perTutorFam.map((f) => f.kids)

  /* ---- Cách làm việc ---- */
  const billing = count(fams, (f) => f.billing).map((x) => ({ label: BILLING[x.k] ?? x.k, n: x.n }))
  const notice = count(fams, (f) => f.notice).map((x) => ({ label: `${x.k} tiếng`, n: x.n }))
  const late = count(fams, (f) => f.late).map((x) => ({ label: `${x.k}%`, n: x.n }))
  const ended = past.filter((s) => s.status !== 'planned')
  const cancelled = ended.filter((s) => s.status === 'cancelled')
  const reasons = count(cancelled, (s) => s.reason).map((x) => ({ label: REASON[x.k] ?? x.k, n: x.n }))
  const owed = cancelled.filter((s) => s.owes).length
  const madeUp = sess.filter((s) => s.kind === 'makeup' && s.status !== 'cancelled').length
  const kinds = count(sess.filter((s) => s.kind !== 'regular'), (s) => s.kind)

  /* ---- Mức dùng tính năng (% gia sư có dùng) ---- */
  const nT = T.length
  const has = (f: (t: RTutor) => boolean) => ({ n: T.filter(f).length, pct: pct(T.filter(f).length, nT) })
  const features = [
    { label: 'Có nhập học sinh', ...has((t) => t.families.length > 0) },
    { label: 'Đặt lịch cố định', ...has((t) => t.slots.length > 0) },
    { label: 'Chốt buổi đã dạy', ...has((t) => t.sessions.some((s) => s.status === 'done')) },
    { label: 'Ghi nhận tiền phụ huynh trả', ...has((t) => t.payments.length > 0) },
    { label: 'Có số tài khoản (phiếu QR)', ...has((t) => t.bank) },
    { label: 'Ghi nhật ký buổi', ...has((t) => t.sessions.some((s) => s.att.some((a) => a.log))) },
    { label: 'Chấm bài tập về nhà', ...has((t) => t.sessions.some((s) => s.att.some((a) => a.hw))) },
    { label: 'Nhận xét nhanh (chip)', ...has((t) => t.sessions.some((s) => s.att.some((a) => (a.tags ?? 0) > 0))) },
    { label: 'Lưu vị trí nhà học sinh', ...has((t) => t.families.some((f) => f.located)) },
    { label: 'Check-in bằng vị trí', ...has((t) => t.sessions.some((s) => s.checkin === 'geo')) },
    { label: 'Buổi dạy bù / học thêm', ...has((t) => t.sessions.some((s) => s.kind !== 'regular')) },
  ]

  /* ---- Tiền (theo tháng, 6 tháng gần nhất) ---- */
  const months = [...new Set(sess.map((s) => s.date.slice(0, 7)))].filter((m) => m <= todayISO.slice(0, 7)).sort().slice(-6)
  const money = months.map((m) => {
    const earned = sess.filter((s) => s.date.startsWith(m)).reduce((t, s) => t + charge(s), 0)
    const paid = T.flatMap((t) => t.payments).filter((p) => p.date.startsWith(m)).reduce((t, p) => t + p.amount, 0)
    const perTutor = T.map((t) => t.sessions.filter((s) => s.date.startsWith(m)).reduce((a, s) => a + charge(s), 0)).filter(Boolean)
    return { month: m, earned, paid, tutors: perTutor.length, medianIncome: median(perTutor) }
  })
  const famsPerTutor = T.map((t) => t.families.filter((f) => !f.archived).length).filter(Boolean)
  const hourly = (() => {
    const done = past.filter((s) => s.status === 'done' && s.minutes)
    const mins = done.reduce((t, s) => t + s.minutes, 0)
    return mins ? Math.round(done.reduce((t, s) => t + charge(s), 0) / (mins / 60)) : 0
  })()
  const payMethods = count(T.flatMap((t) => t.payments), (p) => p.method)

  return {
    totals: { tutors: nT, families: fams.length, students: studs.length, slots: slots.length, sessions: ended.length },
    market: {
      feeTable, feeMedian: median(allFees), feeAvg: avg(allFees), hourly,
      multiKid: pct(kidsPerFam.filter((n) => n >= 2).length, kidsPerFam.length),
      together: pct(slots.filter((s) => s.members >= 2).length, slots.length),
    },
    schedule: { heat, durations, perWeek },
    behavior: { billing, notice, late, cancelRate: pct(cancelled.length, ended.length), reasons, owed, madeUp, kinds },
    features,
    money: { months: money, famsPerTutor: median(famsPerTutor), payMethods },
    cells: raw.cells,
  }
}

/** Xuất bảng ra CSV (mở bằng Excel/Google Sheets) */
export function toCSV(rows: Record<string, string | number>[]) {
  if (!rows.length) return ''
  const head = Object.keys(rows[0])
  const esc = (v: string | number) => {
    // ô chữ bắt đầu bằng = + - @ thì Excel chạy như công thức → thêm ' phía trước (số âm vẫn giữ nguyên)
    const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + [head.join(','), ...rows.map((r) => head.map((h) => esc(r[h] ?? '')).join(','))].join('\n')
}
