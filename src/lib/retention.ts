import type { DB } from '@/data/types'
import { addMonths, monthOf } from '@/lib/date'
import { balance, makeupOwed } from '@/lib/billing'

/** Giữ dữ liệu buổi học và tiền trong 6 tháng gần nhất (cộng tháng hiện tại) */
export const KEEP_MONTHS = 6

/** Mốc xoá: mọi buổi và khoản trả có ngày trước mốc này sẽ bị xoá */
export const retentionCutoff = (todayISO: string, keep = KEEP_MONTHS) => addMonths(monthOf(todayISO), -keep) + '-01'

/**
 * Xoá buổi học và khoản trả trước mốc. Xoá trọn tháng để phiếu trọn tháng không bị lệch.
 * Không làm mất tiền nợ: số dư và số buổi nợ dạy bù của phần bị xoá dồn vào family.carry / makeupCarry.
 * Trả về null nếu không có gì để xoá.
 */
export function pruneOld(db: DB, cutoff: string): DB | null {
  const oldS = db.sessions.filter((s) => s.date < cutoff)
  const oldP = db.payments.filter((p) => p.date < cutoff)
  const oldC = (db.charges ?? []).filter((c) => c.date < cutoff)
  if (!oldS.length && !oldP.length && !oldC.length) return null
  // không đưa lịch cố định vào: chỉ tính phần dữ liệu cũ, không sinh buổi dự kiến
  const old = { ...db, slots: [], sessions: oldS, payments: oldP, charges: oldC }
  const families = db.families.map((f) => {
    if (!oldS.some((s) => s.familyId === f.id) && !oldP.some((p) => p.familyId === f.id) && !oldC.some((c) => c.familyId === f.id)) return f
    // balance/makeupOwed trên phần cũ đã gồm carry trước đó → thành carry mới
    return { ...f, carry: balance(old, f), makeupCarry: makeupOwed(old, f.id) }
  })
  return {
    ...db,
    families,
    sessions: db.sessions.filter((s) => s.date >= cutoff),
    payments: db.payments.filter((p) => p.date >= cutoff),
    charges: (db.charges ?? []).filter((c) => c.date >= cutoff),
  }
}
