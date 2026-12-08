import type { DB, Session, Slot } from '@/data/types'
import { addDays, weekday } from '@/lib/date'

/** Sinh trước bao nhiêu ngày tới */
export const HORIZON_DAYS = 14

/** Thành viên còn học của khung lịch (bỏ bé tạm nghỉ / đã dừng) */
export function activeMembers(db: Pick<DB, 'students'>, slot: Slot) {
  return slot.members.filter((m) => db.students.find((s) => s.id === m.studentId)?.status === 'active')
}

/**
 * Các buổi còn thiếu theo lịch cố định trong [from, to] (gồm 2 đầu).
 * Không sinh trùng: một buổi đã có cùng slotId + slotDate (kể cả đã huỷ / đã dời) thì bỏ qua.
 */
export function missingSessions(db: DB, from: string, to: string, newId: () => string): Session[] {
  const have = new Set(db.sessions.filter((s) => s.slotId).map((s) => s.slotId + '|' + s.slotDate))
  const out: Session[] = []
  for (const slot of db.slots) {
    const fam = db.families.find((f) => f.id === slot.familyId)
    if (!fam || fam.archived) continue
    const members = activeMembers(db, slot)
    if (!members.length) continue
    let d = from < slot.from ? slot.from : from
    // nhảy tới ngày đúng thứ
    const shift = (slot.weekday - weekday(d) + 7) % 7
    d = addDays(d, shift)
    for (; d <= to; d = addDays(d, 7)) {
      if (slot.until && d >= slot.until) break
      if (have.has(slot.id + '|' + d)) continue
      out.push({
        id: newId(), familyId: slot.familyId, slotId: slot.id, slotDate: d, date: d,
        start: slot.start, minutes: slot.minutes, kind: 'regular', status: 'planned',
        attendees: members.map((m) => ({ studentId: m.studentId, present: true, fee: m.fee })),
      })
    }
  }
  return out
}

/** Buổi dự kiến chưa đụng tới (an toàn để xoá rồi sinh lại khi đổi lịch) */
export const untouched = (s: Session, fromDate: string) =>
  s.status === 'planned' && !s.checkIn && s.date >= fromDate && !s.note &&
  s.attendees.every((a) => !a.taught && !a.homework && !a.note)

/**
 * Đổi lịch / đổi trạng thái học sinh: xoá các buổi dự kiến chưa đụng tới từ `fromDate`
 * của nhà đó, rồi sinh lại theo lịch mới. Trả về mảng sessions mới.
 */
export function regenerate(db: DB, familyId: string, fromDate: string, newId: () => string): Session[] {
  const keep = db.sessions.filter((s) => !(s.familyId === familyId && s.slotId && untouched(s, fromDate)))
  const next = { ...db, sessions: keep }
  const add = missingSessions(next, fromDate, addDays(fromDate, HORIZON_DAYS), newId).filter((s) => s.familyId === familyId)
  return [...keep, ...add]
}

/** Lấy buổi theo ngày, sắp theo giờ */
export const byTime = (a: Session, b: Session) => (a.date + a.start).localeCompare(b.date + b.start)
