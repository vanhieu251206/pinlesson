import { describe, expect, it } from 'vitest'
import { type RTutor, median, normGrade, normSubject, research, toCSV } from '@/lib/research'

const tutor = (o: Partial<RTutor>): RTutor => ({ bank: false, families: [], students: [], slots: [], sessions: [], payments: [], ...o })
const raw = {
  cells: [],
  tutors: [
    tutor({
      bank: true,
      families: [{ id: 'a', billing: 'advance', archived: false, located: true, notice: 12, late: 50, makeup: true }],
      students: [{ fid: 'a', grade: 'lớp 08', subject: 'TOÁN ', fee: 180000, status: 'active' }, { fid: 'a', grade: '5', subject: 'toán', fee: 120000, status: 'active' }],
      slots: [{ fid: 'a', weekday: 2, start: '18:00', minutes: 90, members: 2, active: true }, { fid: 'a', weekday: 4, start: '18:00', minutes: 90, members: 2, active: true }],
      sessions: [
        { fid: 'a', date: '2026-11-03', start: '18:00', minutes: 90, kind: 'regular', status: 'done', checkin: 'geo', att: [{ present: true, fee: 180000, log: true, hw: 'done', tags: 1 }, { present: true, fee: 120000 }] },
        { fid: 'a', date: '2026-11-05', start: '18:00', minutes: 90, kind: 'regular', status: 'cancelled', reason: 'parent_notice', owes: true, att: [] },
      ],
      payments: [{ fid: 'a', date: '2026-11-02', amount: 600000, method: 'bank' }],
    }),
    tutor({
      families: [{ id: 'b', billing: 'per_session', archived: false, located: false, notice: 24, late: 100 }, { id: 'x', billing: 'monthly', archived: true, located: false }],
      students: [{ fid: 'b', grade: 'Lớp 8', subject: 'Toán', fee: 200000, status: 'active' }, { fid: 'x', grade: 'Lớp 9', subject: 'Văn', fee: 999000, status: 'active' }],
      slots: [{ fid: 'b', weekday: 6, start: '08:30', minutes: 120, members: 1, active: true }, { fid: 'b', weekday: 1, start: '08:30', minutes: 120, members: 1, active: false }],
      sessions: [{ fid: 'b', date: '2026-11-07', start: '08:30', minutes: 120, kind: 'extra', status: 'done', att: [{ present: true, fee: 200000 }] }],
    }),
  ],
}
const r = research(raw, '2026-11-30')

describe('số liệu nghiên cứu (đã bỏ thông tin nhận diện)', () => {
  it('chuẩn hoá lớp và môn gõ tay', () => {
    expect(normGrade('lớp 08')).toBe('Lớp 8')
    expect(normGrade('5')).toBe('Lớp 5')
    expect(normSubject('  TOÁN  ')).toBe('Toán')
  })
  it('học phí theo lớp × môn, bỏ nhà đã ngưng dạy', () => {
    const l8 = r.market.feeTable.find((x) => x.grade === 'Lớp 8' && x.subject === 'Toán')!
    expect(l8).toMatchObject({ students: 2, tutors: 2, median: 190000, min: 180000, max: 200000 })
    expect(r.market.feeTable.find((x) => x.subject === 'Văn')).toBeUndefined()
    expect(r.totals).toMatchObject({ tutors: 2, families: 2, students: 3, slots: 3 })
  })
  it('lịch: thứ × giờ, thời lượng, buổi/tuần', () => {
    expect(r.schedule.heat[2][18]).toBe(1)
    expect(r.schedule.heat[6][8]).toBe(1)
    expect(r.schedule.durations).toEqual([{ minutes: 90, n: 2 }, { minutes: 120, n: 1 }])
    expect(r.schedule.perWeek).toEqual([{ k: 1, n: 1 }, { k: 2, n: 1 }])
    expect(r.market.together).toBe(67)
    expect(r.market.multiKid).toBe(50)
  })
  it('hành vi: cách thu, tỷ lệ nghỉ, lý do', () => {
    expect(r.behavior.cancelRate).toBe(33)
    expect(r.behavior.reasons).toEqual([{ label: 'Phụ huynh báo trước', n: 1 }])
    expect(r.behavior.billing.map((b) => b.label)).toEqual(expect.arrayContaining(['Thu trước đầu tháng', 'Theo buổi, thu cuối kỳ']))
  })
  it('tính năng: % gia sư có dùng', () => {
    expect(r.features.find((f) => f.label === 'Check-in bằng vị trí')).toMatchObject({ n: 1, pct: 50 })
    expect(r.features.find((f) => f.label === 'Có số tài khoản (phiếu QR)')!.pct).toBe(50)
  })
  it('tiền theo tháng + thu nhập/giờ', () => {
    expect(r.money.months).toEqual([{ month: '2026-11', earned: 500000, paid: 600000, tutors: 2, medianIncome: 250000 }])
    expect(r.market.hourly).toBe(Math.round(500000 / 3.5))
  })
  it('trung vị và CSV', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(toCSV([{ a: 'x,y', b: 1 }])).toBe('﻿a,b\n"x,y",1')
    expect(toCSV([{ a: '=HYPERLINK("x")', b: -5 }])).toBe('﻿a,b\n"\'=HYPERLINK(""x"")",-5')
  })
})
