import { describe, expect, it } from 'vitest'
import type { DB, Family, Session } from '@/data/types'
import { emptyDB } from '@/data/store'
import { balance, makeupOwed, monthLines, monthsOwing, noticeReason, pctOf, policyOutcome, sessionCharge, statement } from '@/lib/billing'

const POL = { noticeHours: 12, lateChargePct: 50, makeupOnNotice: true }
const fam = (o: Partial<Family> = {}): Family => ({ id: 'f', name: 'Nhà chị Lan', billing: 'per_session', monthlyFee: 0, policy: POL, createdAt: '2026-11-01', ...o })
const ses = (o: Partial<Session>): Session => ({
  id: Math.random().toString(36), familyId: 'f', date: '2026-12-01', start: '18:00', minutes: 90, kind: 'regular', status: 'done',
  attendees: [{ studentId: 'a', present: true, fee: 150000 }], ...o,
})
function mk(sessions: Session[], payments: DB['payments'] = []): DB {
  const d = emptyDB()
  d.students = [
    { id: 'a', familyId: 'f', name: 'Minh', fee: 150000, status: 'active' },
    { id: 'b', familyId: 'f', name: 'Na', fee: 120000, status: 'active' },
  ]
  d.sessions = sessions
  d.payments = payments
  return d
}
const both = (pa = true, pb = true, absentFee = 0) => [
  { studentId: 'a', present: pa, fee: 150000, absentFee: pa ? 0 : absentFee },
  { studentId: 'b', present: pb, fee: 120000, absentFee: pb ? 0 : absentFee },
]

describe('tiền 1 buổi', () => {
  it('buổi đã dạy tính đủ giá', () => expect(sessionCharge(ses({}))).toBe(150000))
  it('buổi dự kiến chưa tính', () => expect(sessionCharge(ses({ status: 'planned' }))).toBe(0))
  it('2 bé học chung: cộng giá từng bé', () => expect(sessionCharge(ses({ attendees: both() }))).toBe(270000))
  it('học chung, 1 bé vắng có báo: chỉ tính bé có mặt', () => expect(sessionCharge(ses({ attendees: both(true, false) }))).toBe(150000))
  it('học chung, 1 bé nghỉ đột xuất 50%', () => expect(sessionCharge(ses({ attendees: both(true, false, 60000) }))).toBe(210000))
  it('buổi huỷ đột xuất tính phí huỷ', () => expect(sessionCharge(ses({ status: 'cancelled', cancelFee: 75000 }))).toBe(75000))
  it('giá trọn gói: bé thứ 2 = 0đ, vắng không đổi tiền', () => {
    const at = [{ studentId: 'a', present: true, fee: 250000 }, { studentId: 'b', present: false, fee: 0 }]
    expect(sessionCharge(ses({ attendees: at }))).toBe(250000)
  })
})

describe('chính sách nghỉ', () => {
  it('báo trước → 0%, có dạy bù', () => expect(policyOutcome(POL, 'parent_notice')).toEqual({ pct: 0, owesMakeup: true }))
  it('đột xuất → theo % của nhà', () => expect(policyOutcome(POL, 'parent_late')).toEqual({ pct: 50, owesMakeup: false }))
  it('gia sư nghỉ → luôn nợ dạy bù', () => expect(policyOutcome(POL, 'tutor')).toEqual({ pct: 0, owesMakeup: true }))
  it('nghỉ lễ → không tính, không bù', () => expect(policyOutcome(POL, 'holiday')).toEqual({ pct: 0, owesMakeup: false }))
  it('phân loại theo giờ báo', () => {
    const now = new Date(2026, 11, 1, 8, 0)
    expect(noticeReason(POL, '2026-12-01', '18:00', now)).toBe('parent_late') // 10h < 12h
    expect(noticeReason(POL, '2026-12-02', '18:00', now)).toBe('parent_notice')
  })
  it('làm tròn phí tới nghìn', () => expect(pctOf(150000, 50)).toBe(75000))
})

describe('dạy bù', () => {
  it('đếm buổi nợ trừ buổi đã bù', () => {
    const db = mk([
      ses({ status: 'cancelled', owesMakeup: true }), ses({ status: 'cancelled', owesMakeup: true }),
      ses({ kind: 'makeup' }), ses({ status: 'cancelled', owesMakeup: false }),
    ])
    expect(makeupOwed(db, 'f')).toBe(1)
  })
})

describe('phiếu học phí và sổ cái', () => {
  const f = fam()
  it('nợ cũ + phát sinh − đã trả', () => {
    const db = mk([
      ses({ date: '2026-11-10' }), ses({ date: '2026-11-17' }), // T11: 300k
      ses({ date: '2026-12-01' }), ses({ date: '2026-12-08', attendees: both() }), // T12: 420k
      ses({ date: '2026-12-15', status: 'planned' }),
    ], [{ id: 'p', familyId: 'f', amount: 200000, date: '2026-11-30', method: 'bank' }])
    const st = statement(db, f, '2026-12')
    expect(st.opening).toBe(100000)
    expect(st.charged).toBe(420000)
    expect(st.closing).toBe(520000)
    expect(balance(db, f)).toBe(520000)
    expect(monthsOwing(db, f)).toBe(2)
  })
  it('trả dư chuyển sang tháng sau (số âm)', () => {
    const db = mk([ses({ date: '2026-11-10' })], [{ id: 'p', familyId: 'f', amount: 600000, date: '2026-11-10', method: 'cash' }])
    expect(statement(db, f, '2026-12').opening).toBe(-450000)
    expect(monthsOwing(db, f)).toBe(0)
  })
  it('trọn tháng: 1 khoản cố định + học thêm', () => {
    const fm = fam({ billing: 'monthly', monthlyFee: 1600000 })
    const db = mk([ses({}), ses({ date: '2026-12-03' }), ses({ date: '2026-12-05', kind: 'extra' })])
    const lines = monthLines(db, fm, '2026-12')
    expect(lines.map((l) => l.amount)).toEqual([1600000, 150000])
  })
  it('trọn tháng: tháng không dạy buổi nào thì không thu', () => {
    const fm = fam({ billing: 'monthly', monthlyFee: 1600000 })
    expect(monthLines(mk([ses({ status: 'cancelled' })]), fm, '2026-12')).toEqual([])
  })
  it('nhãn dòng ghi tên các bé có mặt', () => {
    const db = mk([ses({ attendees: both(true, false, 60000) })])
    expect(monthLines(db, f, '2026-12')[0].label).toBe('Minh · Na nghỉ đột xuất')
  })
})

describe('tự xoá dữ liệu cũ hơn 6 tháng', async () => {
  const { pruneOld, retentionCutoff } = await import('@/lib/retention')
  it('mốc xoá = đầu tháng cách 6 tháng', () => expect(retentionCutoff('2026-12-08')).toBe('2026-06-01'))
  it('xoá buổi + tiền cũ nhưng giữ nguyên số dư và nợ dạy bù', () => {
    const db = mk([
      ses({ date: '2026-04-10' }), ses({ date: '2026-05-10' }),
      ses({ date: '2026-05-12', status: 'cancelled', owesMakeup: true }),
      ses({ date: '2026-12-01' }),
    ], [{ id: 'p', familyId: 'f', amount: 100000, date: '2026-05-20', method: 'cash' }])
    db.families = [fam()]
    const before = balance(db, db.families[0])
    const next = pruneOld(db, '2026-06-01')!
    expect(next.sessions).toHaveLength(1)
    expect(next.payments).toHaveLength(0)
    expect(balance(next, next.families[0])).toBe(before)
    expect(next.families[0].carry).toBe(200000)
    expect(makeupOwed(next, 'f')).toBe(1)
    expect(statement(next, next.families[0], '2026-12').opening).toBe(200000)
  })
  it('không có gì cũ → null', () => expect(pruneOld(mk([ses({})]), '2026-06-01')).toBeNull())
})
