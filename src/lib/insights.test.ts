import { describe, expect, it } from 'vitest'
import type { DB, Family, Session } from '@/data/types'
import { emptyDB } from '@/data/store'
import { creditSessions, dueOf, monthReport, monthSeries, packageAmount, perSessionFee, reminderText, reportText, cancelRates } from '@/lib/insights'

const fam = (o: Partial<Family> = {}): Family => ({
  id: 'f', name: 'Nhà chị Lan', parentName: 'chị Lan', billing: 'per_session', monthlyFee: 0,
  policy: { noticeHours: 12, lateChargePct: 50, makeupOnNotice: true }, createdAt: '2026-11-01', ...o,
})
const ses = (date: string, o: Partial<Session> = {}): Session => ({
  id: date + Math.random(), familyId: 'f', date, start: '18:00', minutes: 90, kind: 'regular', status: 'done',
  attendees: [{ studentId: 'a', present: true, fee: 150000 }], ...o,
})
function mk(f: Family, sessions: Session[], pays: [string, number][] = []): DB {
  const d = emptyDB()
  d.families = [f]
  d.students = [{ id: 'a', familyId: 'f', name: 'Minh', subject: 'Toán', fee: 150000, status: 'active' }]
  d.slots = [{ id: 's', familyId: 'f', weekday: 2, start: '18:00', minutes: 90, from: '2026-11-01', members: [{ studentId: 'a', fee: 150000 }] }]
  d.sessions = sessions
  d.payments = pays.map(([date, amount], i) => ({ id: 'p' + i, familyId: 'f', date, amount, method: 'bank' as const }))
  return d
}

describe('gói trả trước', () => {
  const f = fam({ billing: 'package', packageSize: 8 })
  it('giá buổi và giá gói', () => {
    const db = mk(f, [])
    expect(perSessionFee(db, f)).toBe(150000)
    expect(packageAmount(db, f)).toBe(1200000)
  })
  it('đóng 8 buổi, dạy 5 → còn 3 buổi, chưa cần nhắc', () => {
    const db = mk(f, ['01', '03', '05', '08', '10'].map((d) => ses('2026-12-' + d)), [['2026-11-30', 1200000]])
    expect(creditSessions(db, f)).toBe(3)
    expect(dueOf(db, f, '2026-12-10')).toBeNull()
  })
  it('còn 1 buổi → nhắc đóng gói mới (trừ phần còn dư)', () => {
    const db = mk(f, Array.from({ length: 7 }, (_, i) => ses(`2026-12-${String(i + 1).padStart(2, '0')}`)), [['2026-11-30', 1200000]])
    const d = dueOf(db, f, '2026-12-08')!
    expect(d.level).toBe('soon')
    expect(d.amount).toBe(1050000)
  })
  it('dạy quá gói → báo nợ', () => {
    const db = mk(f, Array.from({ length: 9 }, (_, i) => ses(`2026-12-0${i + 1}`)), [['2026-11-30', 1200000]])
    expect(dueOf(db, f, '2026-12-10')!.level).toBe('late')
  })
})

describe('hạn thu tiền theo buổi', () => {
  it('chưa tới ngày chốt → không nhắc; sát ngày → soon; tới ngày → due', () => {
    const f = fam({ billDay: 10 })
    const db = mk(f, [ses('2026-12-01')])
    expect(dueOf(db, f, '2026-12-05')).toBeNull()
    expect(dueOf(db, f, '2026-12-08')!.level).toBe('soon')
    expect(dueOf(db, f, '2026-12-10')!.level).toBe('due')
  })
  it('chốt cuối tháng mặc định', () => {
    const f = fam()
    const db = mk(f, [ses('2026-12-01')])
    expect(dueOf(db, f, '2026-12-20')).toBeNull()
    expect(dueOf(db, f, '2026-12-31')!.level).toBe('due')
  })
  it('nợ tháng trước chưa trả → late', () => {
    const f = fam()
    const db = mk(f, [ses('2026-11-10'), ses('2026-12-01')])
    expect(dueOf(db, f, '2026-12-15')!.level).toBe('late')
  })
  it('đã trả đủ → không nhắc', () => {
    const f = fam()
    expect(dueOf(mk(f, [ses('2026-11-10')], [['2026-11-30', 150000]]), f, '2026-12-31')).toBeNull()
  })
})

describe('báo cáo và tin nhắn', () => {
  const f = fam()
  const db = mk(f, [
    ses('2026-12-01', { attendees: [{ studentId: 'a', present: true, fee: 150000, taught: 'Phân số', hwDone: 'done', tags: ['Tiến bộ'] }] }),
    ses('2026-12-03', { attendees: [{ studentId: 'a', present: true, fee: 150000, taught: 'Số thập phân', hwDone: 'none', tags: ['Mất tập trung', 'Tiến bộ'] }] }),
    ses('2026-12-05', { status: 'cancelled' }),
  ])
  it('đếm buổi, bài tập, nhận xét', () => {
    const r = monthReport(db, db.students[0], '2026-12')
    expect(r.attended).toBe(2)
    expect(r.absent).toBe(1)
    expect([r.hwDone, r.hwTotal]).toEqual([1, 2])
    expect(r.tags[0]).toEqual(['Tiến bộ', 2])
  })
  it('tin nhắn báo cáo', () => {
    const t = reportText(db, f, db.students[0], '2026-12')
    expect(t).toContain('Số buổi học: 2 (nghỉ 1 buổi)')
    expect(t).toContain('Phân số; Số thập phân')
    expect(t).toContain('Cần cố gắng: mất tập trung')
  })
  it('tin nhắc nợ 3 mức đều có số tiền', () => {
    for (const l of [0, 1, 2] as const) expect(reminderText(l, f, 450000, 'tháng 12')).toContain('450.000đ')
  })
  it('thống kê 6 tháng và tỷ lệ nghỉ', () => {
    const s = monthSeries(db, '2026-12')
    expect(s).toHaveLength(6)
    expect(s[5]).toMatchObject({ sessions: 2, earned: 300000, cancelled: 1, minutes: 180 })
    expect(cancelRates(db, '2026-12-01', '2026-12-31')[0]).toMatchObject({ total: 3, cancelled: 1 })
  })
})
