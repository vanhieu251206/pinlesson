import type { Attendee, CancelReason, DB, Charge, Family, Payment, Session, SessionKind, Slot, Student, StudentStatus } from '@/data/types'
import { emptyDB, ensureSessions, getDB, newId, replaceDB, restore, snapshot, update } from '@/data/store'
import { addDays, today, weekday } from '@/lib/date'
import { missingSessions, regenerate, slotFor } from '@/lib/schedule'
import { retentionCutoff } from '@/lib/retention'
import { makeupOwed, pctOf, policyOutcome } from '@/lib/billing'

/* ---------------- Gia đình + học sinh ---------------- */

export function newFamily(): Family {
  return {
    id: newId(), name: '', billing: 'advance', monthlyFee: 0,
    policy: { ...getDB().settings.defaultPolicy }, createdAt: today(),
  }
}
export const newStudent = (familyId: string): Student => ({ id: newId(), familyId, name: '', fee: 0, status: 'active' })

/**
 * Tên tự ghép từ tên các bé: "Minh", "Minh & Na", "Minh, Na +1".
 * Trùng tên nhà khác thì thêm lớp ("Minh (lớp 7)"), chưa có lớp thì thêm số ("Minh 2").
 */
export function autoFamilyName(db: Pick<DB, 'families'>, famId: string, kids: Student[]): string {
  const act = kids.filter((k) => k.status === 'active')
  const pool = act.length ? act : kids
  const xs = pool.map((k) => k.name.trim()).filter(Boolean)
  const n = xs.length <= 1 ? xs[0] || 'Học sinh' : xs.length === 2 ? `${xs[0]} & ${xs[1]}` : `${xs[0]}, ${xs[1]} +${xs.length - 2}`
  const taken = new Set(db.families.filter((f) => f.id !== famId && !f.archived).map((f) => f.name.trim().toLowerCase()))
  const free = (x: string) => !taken.has(x.toLowerCase())
  if (free(n)) return n
  const g = pool[0]?.grade?.trim()
  if (g) {
    const c = `${n} (${/^\d+$/.test(g) ? 'lớp ' + g : g.charAt(0).toLowerCase() + g.slice(1)})`
    if (free(c)) return c
  }
  for (let i = 2; ; i++) if (free(`${n} ${i}`)) return `${n} ${i}`
}

export function saveFamily(fam: Family, students: Student[]) {
  update((d) => {
    if (fam.autoName) fam = { ...fam, name: autoFamilyName(d, fam.id, students) }
    const i = d.families.findIndex((f) => f.id === fam.id)
    if (i >= 0) d.families[i] = fam; else d.families.push(fam)
    const before = d.students.filter((s) => s.familyId === fam.id)
    d.students = d.students.filter((s) => s.familyId !== fam.id).concat(students)
    // bé đổi trạng thái → sinh lại buổi dự kiến của nhà
    const changed = students.some((s) => before.find((b) => b.id === s.id)?.status !== s.status)
    if (changed && i >= 0) d.sessions = regenerate(d, fam.id, today(), newId)
  })
}

export function setStudentStatus(id: string, status: StudentStatus) {
  update((d) => {
    const s = d.students.find((x) => x.id === id)
    if (!s) return
    s.status = status
    const f = d.families.find((x) => x.id === s.familyId)
    if (f?.autoName) f.name = autoFamilyName(d, f.id, d.students.filter((x) => x.familyId === f.id))
    d.sessions = regenerate(d, s.familyId, today(), newId)
  })
}

export function archiveFamily(id: string, archived: boolean) {
  update((d) => {
    const f = d.families.find((x) => x.id === id)
    if (!f) return
    f.archived = archived
    // bỏ các buổi dự kiến tương lai chưa đụng
    if (archived) d.sessions = d.sessions.filter((s) => !(s.familyId === id && s.status === 'planned' && s.date >= today() && !s.checkIn))
  })
  if (!archived) ensureSessions()
}

/** Xoá hẳn 1 nhà cùng mọi dữ liệu liên quan */
export function deleteFamily(id: string) {
  update((d) => {
    d.families = d.families.filter((f) => f.id !== id)
    d.students = d.students.filter((s) => s.familyId !== id)
    d.slots = d.slots.filter((s) => s.familyId !== id)
    d.sessions = d.sessions.filter((s) => s.familyId !== id)
    d.payments = d.payments.filter((p) => p.familyId !== id)
    d.charges = d.charges.filter((c) => c.familyId !== id)
  })
}

/* ---------------- Lịch cố định ---------------- */

/**
 * Lưu khung lịch. Ngày bắt đầu trong quá khứ thì tạo bù đủ các buổi đã qua từ ngày đó
 * (tối đa 6 tháng, bằng thời gian app giữ dữ liệu), không chỉ 31 ngày như lúc mở app.
 * Trả về mã các buổi đã qua còn "chưa chốt" của khung này, để hỏi chốt nhanh.
 */
export function saveSlot(slot: Slot): string[] {
  const t = today()
  update((d) => {
    const i = d.slots.findIndex((s) => s.id === slot.id)
    if (i >= 0) d.slots[i] = slot; else d.slots.push(slot)
    d.sessions = regenerate(d, slot.familyId, slot.from > t ? slot.from : t, newId)
    if (slot.from < t) {
      const cut = retentionCutoff(t)
      const past = missingSessions(d, slot.from > cut ? slot.from : cut, addDays(t, -1), newId).filter((s) => s.slotId === slot.id)
      d.sessions.push(...past)
    }
  })
  ensureSessions()
  return getDB().sessions.filter((s) => s.slotId === slot.id && s.status === 'planned' && s.date < t).map((s) => s.id)
}

/** Kết thúc khung lịch từ hôm nay (giữ lịch sử) */
export function endSlot(id: string) {
  update((d) => {
    const s = d.slots.find((x) => x.id === id)
    if (!s) return
    if (s.from >= today()) d.slots = d.slots.filter((x) => x.id !== id)
    else s.until = today()
    d.sessions = regenerate(d, s.familyId, today(), newId)
  })
}

/* ---------------- Buổi học ---------------- */

function patchSession(id: string, fn: (s: Session, d: DB) => void) {
  update((d) => { const s = d.sessions.find((x) => x.id === id); if (s) fn(s, d) })
}

export function checkIn(id: string, method: 'geo' | 'tap' | 'manual', pos?: { lat: number; lng: number }) {
  patchSession(id, (s) => { s.checkIn = { at: new Date().toISOString(), method, ...pos } })
}

/** Chốt buổi: đã dạy (kèm điểm danh từng bé) */
export function markDone(id: string, attendees: Attendee[], minutes: number, extra?: { online?: boolean; note?: string }) {
  patchSession(id, (s) => {
    s.status = 'done'
    s.attendees = attendees
    s.minutes = minutes
    s.cancelReason = undefined
    s.cancelFee = undefined
    s.owesMakeup = undefined
    if (extra) Object.assign(s, extra)
    if (!s.checkIn) s.checkIn = { at: new Date().toISOString(), method: 'manual' }
  })
}

/** Chốt nhanh: tất cả có mặt, giữ giá & thời lượng dự kiến. Trả về hàm hoàn tác */
export function quickDone(ids: string[]): () => void {
  const snap = snapshot()
  update((d) => {
    for (const s of d.sessions) {
      if (!ids.includes(s.id) || s.status !== 'planned') continue
      s.status = 'done'
      s.attendees = s.attendees.map((a) => ({ ...a, present: true, absentFee: 0 }))
      if (!s.checkIn) s.checkIn = { at: new Date().toISOString(), method: 'tap' }
    }
  })
  return () => restore(snap)
}

/** Chạy 1 thao tác, trả về hàm hoàn tác */
export function withUndo(fn: () => void): () => void {
  const snap = snapshot()
  fn()
  return () => restore(snap)
}

export function cancelSession(id: string, reason: CancelReason, fee: number, owesMakeup: boolean, note?: string) {
  patchSession(id, (s) => {
    s.status = 'cancelled'
    s.cancelReason = reason
    s.cancelFee = fee
    s.owesMakeup = owesMakeup
    if (note !== undefined) s.note = note
  })
}

/** Gợi ý phí huỷ cả buổi theo chính sách của nhà */
export function suggestCancel(fam: Family, s: Session, reason: CancelReason) {
  const o = policyOutcome(fam.policy, reason)
  return { fee: s.attendees.reduce((t, a) => t + pctOf(a.fee, o.pct), 0), owesMakeup: o.owesMakeup, pct: o.pct }
}

/**
 * Không bù nữa: đưa số buổi nợ dạy bù về 0. Bỏ cờ "nợ bù" ở các buổi nghỉ (mới nhất trước),
 * còn thiếu thì trừ vào số nợ chuyển từ sổ cũ. Dạy bù dư (số âm) thì ghi nhận cho hết dư.
 */
export function waiveMakeup(familyId: string) {
  update((d) => {
    let x = makeupOwed(d, familyId)
    const f = d.families.find((y) => y.id === familyId)
    if (!f || !x) return
    if (x < 0) { f.makeupCarry = (f.makeupCarry || 0) - x; return }
    const owing = d.sessions.filter((s) => s.familyId === familyId && s.status === 'cancelled' && s.owesMakeup).sort((a, b) => b.date.localeCompare(a.date))
    for (const s of owing) { if (x <= 0) break; s.owesMakeup = false; x-- }
    if (x > 0) f.makeupCarry = Math.max(0, (f.makeupCarry || 0) - x)
  })
}

/** Đưa buổi về trạng thái chưa chốt */
export function reopenSession(id: string) {
  patchSession(id, (s) => {
    s.status = 'planned'
    s.cancelReason = undefined; s.cancelFee = undefined; s.owesMakeup = undefined
    s.attendees = s.attendees.map((a) => ({ ...a, present: true, absentFee: 0 }))
  })
}

export function moveSession(id: string, date: string, start: string, minutes: number) {
  patchSession(id, (s) => { s.date = date; s.start = start; s.minutes = minutes })
}

export function saveLog(id: string, studentId: string, log: Pick<Attendee, 'taught' | 'homework' | 'note' | 'hwDone' | 'tags'>) {
  patchSession(id, (s) => { const a = s.attendees.find((x) => x.studentId === studentId); if (a) Object.assign(a, log) })
}

/**
 * Thêm 1 buổi. Học thêm / buổi thường mà rơi đúng thứ của lịch cố định, ngày đó lịch chưa có buổi
 * (vd tạo lịch ngày 9, thêm buổi ngày 2 cùng thứ) thì tự tính là buổi THEO LỊCH, giá theo khung lịch,
 * không bị coi là phát sinh. Dạy bù / học thử thì giữ nguyên loại đã chọn.
 */
export function addSession(familyId: string, kind: SessionKind, date: string, start: string, minutes: number, studentIds: string[]): string {
  const d = getDB()
  const id = newId()
  const slot = kind === 'extra' || kind === 'regular' ? slotFor(d, familyId, date, start) : undefined
  const attendees: Attendee[] = studentIds.map((sid) => {
    const st = d.students.find((x) => x.id === sid)!
    const m = slot?.members.find((x) => x.studentId === sid)
    return { studentId: sid, present: true, fee: kind === 'trial' ? 0 : m ? m.fee : st.fee }
  })
  const s: Session = slot
    ? { id, familyId, slotId: slot.id, slotDate: date, date, start, minutes, kind: 'regular', status: 'planned', attendees, ...(slot.subject ? { subject: slot.subject } : {}) }
    : { id, familyId, date, start, minutes, kind, status: 'planned', attendees }
  update((x) => { x.sessions.push(s) })
  return id
}

/** Buổi xoá được: ngoài lịch, hoặc buổi thêm tay trước ngày bắt đầu lịch (lịch không tự sinh lại ngày đó) */
export function canDelete(d: Pick<DB, 'slots'>, s: Session) {
  if (!s.slotId) return true
  const slot = d.slots.find((x) => x.id === s.slotId)
  return !slot || (s.slotDate ?? s.date) < slot.from
}

/** Buổi theo lịch thì huỷ chứ không xoá, để không bị sinh lại */
export function deleteSession(id: string) {
  update((d) => { d.sessions = d.sessions.filter((s) => s.id !== id || !canDelete(d, s)) })
}

/* ---------------- Thanh toán ---------------- */

export function addPayment(p: Omit<Payment, 'id'>) { update((d) => { d.payments.push({ ...p, id: newId() }) }) }
/* ---------------- Khoản phát sinh ---------------- */

export function addCharge(c: Omit<Charge, 'id'>) { update((d) => { d.charges.push({ ...c, id: newId() }) }) }
export function updateCharge(id: string, patch: Partial<Omit<Charge, 'id' | 'familyId'>>) {
  update((d) => { const c = d.charges.find((x) => x.id === id); if (c) Object.assign(c, patch) })
}
export function deleteCharge(id: string) { update((d) => { d.charges = d.charges.filter((c) => c.id !== id) }) }

export function updatePayment(id: string, patch: Partial<Omit<Payment, 'id' | 'familyId'>>) {
  update((d) => { const p = d.payments.find((x) => x.id === id); if (p) Object.assign(p, patch) })
}
export function deletePayment(id: string) { update((d) => { d.payments = d.payments.filter((p) => p.id !== id) }) }

/* ---------------- Dữ liệu mẫu (chỉ bản dev: test + chụp ảnh) ---------------- */

/** Dữ liệu mẫu: 1 nhà 2 bé học chung + học nối tiếp, 1 nhà 1 bé, 1 nhà trọn tháng; có sẵn buổi đã dạy, nghỉ, trả tiền */
export function seedDemo() {
  const d = emptyDB()
  d.settings = { ...d.settings, tutorName: 'Cô Hà', bankBin: '970422', bankAcc: '0123456789', bankHolder: 'NGUYEN THU HA' }
  const t = today()
  const start = addDays(t, -27)
  const pol = d.settings.defaultPolicy
  const fam = (name: string, o: Partial<Family>): Family => ({ id: newId(), name, billing: 'per_session', monthlyFee: 0, policy: { ...pol }, createdAt: start, ...o })
  const lan = fam('Nhà chị Lan', { parentName: 'chị Lan', billDay: 5, phone: '0912345678', address: '12 ngõ 45 Trần Duy Hưng', lat: 21.0122, lng: 105.8003 })
  const tuan = fam('Nhà anh Tuấn', { parentName: 'anh Tuấn', address: '88 Nguyễn Trãi', lat: 20.9987, lng: 105.8102, billing: 'package', packageSize: 8, policy: { ...pol, lateChargePct: 100 } })
  const mai = fam('Nhà cô Mai', { parentName: 'cô Mai', billing: 'monthly', monthlyFee: 1600000, address: 'Chung cư Golden Palace' })
  d.families = [lan, tuan, mai]
  const st = (familyId: string, name: string, grade: string, subject: string, fee: number): Student =>
    ({ id: newId(), familyId, name, grade, subject, book: 'Kết nối tri thức', fee, status: 'active' })
  const minh = st(lan.id, 'Minh', 'Lớp 8', 'Toán', 180000)
  const na = st(lan.id, 'Na', 'Lớp 5', 'Toán', 150000)
  const khoa = st(tuan.id, 'Khoa', 'Lớp 9', 'Toán ôn thi vào 10', 200000)
  const vy = st(mai.id, 'Vy', 'Lớp 6', 'Tin học', 0)
  d.students = [minh, na, khoa, vy]
  const wd = (n: number) => (weekday(t) + n + 7) % 7
  d.slots = [
    // nhà chị Lan: T2/T5 hai bé học chung (giá ưu đãi cho bé thứ 2), T7 riêng Minh
    { id: newId(), familyId: lan.id, weekday: wd(0), start: '18:00', minutes: 90, from: start, members: [{ studentId: minh.id, fee: 180000 }, { studentId: na.id, fee: 120000 }] },
    { id: newId(), familyId: lan.id, weekday: wd(3), start: '18:00', minutes: 90, from: start, members: [{ studentId: minh.id, fee: 180000 }, { studentId: na.id, fee: 120000 }] },
    { id: newId(), familyId: tuan.id, weekday: wd(-1), start: '19:30', minutes: 120, from: start, members: [{ studentId: khoa.id, fee: 200000 }] },
    { id: newId(), familyId: tuan.id, weekday: wd(2), start: '19:30', minutes: 120, from: start, members: [{ studentId: khoa.id, fee: 200000 }] },
    { id: newId(), familyId: mai.id, weekday: wd(1), start: '17:00', minutes: 90, from: start, members: [{ studentId: vy.id, fee: 0 }] },
  ]
  replaceDB(d)
  ensureSessions()
  // chốt các buổi trong quá khứ: phần lớn đã dạy, vài buổi nghỉ để thấy đủ tình huống
  update((x) => {
    const past = x.sessions.filter((s) => s.date < t).sort((a, b) => a.date.localeCompare(b.date))
    past.forEach((s, i) => {
      s.status = 'done'
      s.checkIn = { at: new Date().toISOString(), method: 'geo' }
      const topics = ['Phân số', 'Số thập phân', 'Tỉ lệ thức', 'Phương trình bậc nhất', 'Hệ thức lượng', 'Hàm số y = ax + b']
      const tags = [['Tiến bộ'], ['Làm bài tốt', 'Tập trung'], ['Mất tập trung'], ['Cần ôn lại'], ['Tiến bộ', 'Tập trung']]
      s.attendees.forEach((a) => {
        a.taught = topics[i % topics.length]; a.homework = 'Bài ' + (i + 1) + ' trang ' + (20 + i)
        a.hwDone = (['done', 'done', 'partial', 'none'] as const)[i % 4]; a.tags = tags[i % tags.length]
      })
    })
    const lanPast = past.filter((s) => s.familyId === lan.id)
    if (lanPast[1]) { lanPast[1].attendees[1].present = false; lanPast[1].attendees[1].absentFee = 60000; lanPast[1].note = 'Na sốt, báo lúc 17h' }
    if (lanPast[3]) Object.assign(lanPast[3], { status: 'cancelled', cancelReason: 'parent_notice', cancelFee: 0, owesMakeup: true, note: 'Cả nhà về quê' })
    const tuanPast = past.filter((s) => s.familyId === tuan.id)
    if (tuanPast[2]) Object.assign(tuanPast[2], { status: 'cancelled', cancelReason: 'parent_late', cancelFee: 200000, owesMakeup: false, note: 'Đến nơi mới biết đi vắng' })
    // buổi gần nhất chưa chốt → vào mục "Chờ xác nhận"
    const last = past[past.length - 1]
    if (last) { last.status = 'planned'; last.checkIn = undefined; last.attendees.forEach((a) => { a.taught = undefined; a.homework = undefined }) }
    x.payments.push(
      { id: newId(), familyId: lan.id, amount: 1500000, date: addDays(t, -10), method: 'bank', note: 'Học phí tháng trước' },
      { id: newId(), familyId: mai.id, amount: 1600000, date: addDays(t, -3), method: 'cash' },
      { id: newId(), familyId: tuan.id, amount: 1600000, date: start, method: 'bank', note: 'Gói 8 buổi' },
    )
  })
}


export function setFamilyLocation(id: string, lat: number, lng: number) {
  update((d) => { const f = d.families.find((x) => x.id === id); if (f) { f.lat = lat; f.lng = lng } })
}
