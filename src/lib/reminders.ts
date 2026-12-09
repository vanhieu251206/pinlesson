/**
 * Tính thông báo nhắc buổi dạy tới hạn. Chạy trên server (Edge Function "remind", 5 phút/lần),
 * không dùng giờ máy: ngày + phút trong ngày (giờ Việt Nam) được truyền vào.
 */
import type { DB, Session } from '@/data/types'
import { addMinutes } from '@/lib/date'
import { missingSessions } from '@/lib/schedule'

export type ReminderKind = 'before' | 'after'
export interface Reminder {
  /** khoá chống gửi trùng: mã buổi, hoặc slot|ngày nếu buổi chưa được sinh */
  key: string
  kind: ReminderKind
  title: string
  body: string
  /** mở app tới đúng buổi: '#/?s=…' hoặc '#/?slot=…&d=…' */
  hash: string
}

/** Sau khi hết giờ bao lâu thì thôi nhắc chốt buổi */
export const AFTER_WINDOW_MIN = 180
export const LEAD_OPTIONS = [5, 10, 15, 30, 60] as const

const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))

export function dueReminders(db: DB, date: string, nowMin: number, lead: number, hideNames: boolean): Reminder[] {
  const families = db.families ?? []
  const students = db.students ?? []
  const sessions = (db.sessions ?? []).filter((s) => s.date === date)
  // buổi theo lịch cố định mà app chưa sinh ra (gia sư lâu không mở app)
  const virtual = missingSessions({ ...db, families, students, slots: db.slots ?? [], sessions: db.sessions ?? [] }, date, date, () => '')
  const out: Reminder[] = []
  for (const s of [...sessions, ...virtual] as Session[]) {
    if (s.status !== 'planned') continue
    const fam = families.find((f) => f.id === s.familyId)
    if (!fam || fam.archived) continue
    const kids = s.attendees.map((a) => students.find((x) => x.id === a.studentId)?.name).filter(Boolean).join(' + ') || fam.name
    const start = toMin(s.start)
    const end = start + s.minutes
    const key = s.id || `${s.slotId}|${s.slotDate}`
    const hash = s.id ? `#/?s=${encodeURIComponent(s.id)}` : `#/?slot=${encodeURIComponent(s.slotId || '')}&d=${s.slotDate}`
    if (start - lead <= nowMin && nowMin < start) {
      const left = start - nowMin
      out.push({
        key, kind: 'before', hash,
        title: hideNames ? `Sắp tới buổi dạy ${s.start}` : `${s.start} dạy ${kids}`,
        body: hideNames ? `Còn ${left} phút nữa` : `${fam.name}${s.online ? ' · online' : ''} · còn ${left} phút`,
      })
    }
    if (end <= nowMin && nowMin < end + AFTER_WINDOW_MIN) {
      out.push({
        key, kind: 'after', hash,
        title: hideNames ? 'Chốt buổi dạy?' : `Chốt buổi ${kids}?`,
        body: `Buổi ${s.start}–${addMinutes(s.start, s.minutes)} chưa ghi. Chạm để chốt.`,
      })
    }
  }
  return out
}

/** Giờ Việt Nam (UTC+7, không có giờ mùa hè) từ thời điểm UTC */
export function vnNow(ms = Date.now()) {
  const d = new Date(ms + 7 * 3600_000)
  return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() }
}
