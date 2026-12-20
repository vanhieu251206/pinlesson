import { describe, expect, it } from 'vitest'
import type { DB, Family, Session } from '@/data/types'
import { emptyDB } from '@/data/store'
import { balance, countText, invoiceView, makeupOwed, monthLines, monthsOwing, noticeReason, pctOf, policyOutcome, sessionCharge, statement } from '@/lib/billing'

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
  it('trọn tháng: tháng chỉ có buổi học thêm thì chỉ tính buổi đó', () => {
    const fm = fam({ billing: 'monthly', monthlyFee: 1600000 })
    expect(monthLines(mk([ses({ kind: 'extra' })]), fm, '2026-12').map((l) => l.amount)).toEqual([150000])
  })
  it('trọn tháng: ghi số buổi đã dạy', () => {
    const fm = fam({ billing: 'monthly', monthlyFee: 1600000 })
    expect(monthLines(mk([ses({}), ses({ date: '2026-12-03' })]), fm, '2026-12')[0].note).toBe('2 buổi đã dạy')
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

describe('thu trước đầu tháng theo lịch (T3-T5-T7, 150k/buổi)', async () => {
  const { dueOf } = await import('@/lib/insights')
  const { missingSessions } = await import('@/lib/schedule')
  const POL0 = { noticeHours: 12, lateChargePct: 50, makeupOnNotice: false }
  const lan = fam({ billing: 'advance', policy: POL0, billDay: 5 })
  const slots = [2, 4, 6].map((w) => ({ id: 's' + w, familyId: 'f', weekday: w, start: '18:00', minutes: 90, members: [{ studentId: 'a', fee: 150000 }], from: '2026-10-01' }))
  const off = (_date: string, late = false): Partial<Session> => ({ status: 'cancelled', cancelReason: late ? 'parent_late' : 'parent_notice', cancelFee: late ? 75000 : 0 })
  /** Sinh buổi theo lịch cho cả tháng, đánh dấu đã dạy, trừ các ngày nghỉ */
  const month = (d: DB, from: string, to: string, offs: Record<string, Partial<Session>> = {}) => {
    let n = 0
    for (const s of missingSessions(d, from, to, () => 'x' + n++ + from)) d.sessions.push({ ...s, status: 'done', ...offs[s.date] })
  }
  // tháng 11: 12 buổi, nghỉ báo trước 17/11, nghỉ đột xuất 24/11 (thu 50%); đầu tháng đã thu đủ 12 × 150k = 1,8tr
  const db = () => {
    const d = mk([], [{ id: 'p11', familyId: 'f', amount: 1800000, date: '2026-11-02', method: 'bank' }])
    d.families = [lan]; d.slots = slots
    month(d, '2026-11-01', '2026-11-30', { '2026-11-17': off('2026-11-17'), '2026-11-24': off('2026-11-24', true) })
    return d
  }

  it('tháng 11/2026 có 12 buổi, tháng 12 có 14 buổi', () => {
    expect(db().sessions).toHaveLength(12)
    const ls = statement(db(), lan, '2026-12', '2026-12-01').lines
    expect(ls.filter((l) => l.status === 'planned')).toHaveLength(14)
    expect(ls[0]).toMatchObject({ date: '2026-12-01', time: '18:00', label: 'Minh', amount: 150000, status: 'planned' })
  })
  it('đầu tháng 12: dự kiến 2,1tr, trừ 150k (nghỉ báo trước) + 75k (nghỉ đột xuất thu nửa) → cần thu 1.875.000', () => {
    const st = statement(db(), lan, '2026-12', '2026-12-01')
    expect(st.charged).toBe(2100000)
    expect(st.opening).toBe(-225000)
    expect(st.refunds.map((r) => r.amount)).toEqual([-150000, -75000])
    expect(st.closing).toBe(1875000)
    expect(balance(db(), lan, '2026-12-01')).toBe(1875000)
  })
  it('nhắc thu từ ngày 1, quá ngày 5 thì nhắc gấp, đã thu thì thôi nhắc', () => {
    expect(dueOf(db(), lan, '2026-12-01')).toMatchObject({ amount: 1875000, level: 'due' })
    expect(dueOf(db(), lan, '2026-12-06')!.level).toBe('late')
    const paid = db(); paid.payments.push({ id: 'p12', familyId: 'f', amount: 1875000, date: '2026-12-02', method: 'bank' })
    expect(dueOf(paid, lan, '2026-12-03')).toBeNull()
  })
  it('tháng 12 nghỉ báo trước 1 buổi + học thêm 1 buổi → bù trừ ở phiếu tháng 1', () => {
    const d = db(); d.payments.push({ id: 'p12', familyId: 'f', amount: 1875000, date: '2026-12-02', method: 'bank' })
    month(d, '2026-12-01', '2026-12-31', { '2026-12-15': off('2026-12-15') })
    d.sessions.push(ses({ date: '2026-12-20', kind: 'extra' }))
    const dec = statement(d, lan, '2026-12', '2026-12-31')
    expect(dec.charged).toBe(2100000) // 13 buổi + 1 học thêm
    expect(dec.closing).toBe(0)
    const jan = statement(d, lan, '2027-01', '2027-01-01')
    expect(jan.opening).toBe(0) // −150k nghỉ, +150k học thêm
    expect(jan.charged).toBe(1950000) // tháng 1/2027: 13 buổi
    expect(jan.closing).toBe(1950000)
  })
})

describe('thu trước: trả thiếu vẫn nhắc, học thêm sau khi thu thì dồn tháng sau', async () => {
  const { dueOf } = await import('@/lib/insights')
  const { advanceOwed } = await import('@/lib/billing')
  const f = fam({ billing: 'advance', billDay: 5 })
  const base = () => { const d = mk([ses({ date: '2026-12-03', status: 'planned' }), ses({ date: '2026-12-05', status: 'planned' })]); d.families = [f]; return d }
  it('trả thiếu 100k → còn nhắc 200k', () => {
    const d = base(); d.payments.push({ id: 'p', familyId: 'f', amount: 100000, date: '2026-12-02', method: 'cash' })
    expect(dueOf(d, f, '2026-12-03')).toMatchObject({ amount: 200000, why: 'Phụ huynh còn trả thiếu' })
  })
  it('đã thu đủ rồi mới học thêm → không nhắc, phiếu ghi cộng vào tháng sau', () => {
    const d = base(); d.payments.push({ id: 'p', familyId: 'f', amount: 300000, date: '2026-12-02', method: 'cash' })
    d.sessions.push(ses({ date: '2026-12-10', kind: 'extra' }))
    const st = statement(d, f, '2026-12', '2026-12-11')
    expect(st.closing).toBe(150000)
    expect(advanceOwed(d, f, st)).toBe(0)
    expect(dueOf(d, f, '2026-12-11')).toBeNull()
  })
})

describe('khoản phát sinh (in đề cương, mua đồ hộ)', () => {
  const withCharges = () => {
    const d = mk([ses({ date: '2026-12-01' }), ses({ date: '2026-12-03' })])
    d.charges = [
      { id: 'c1', familyId: 'f', date: '2026-12-05', amount: 30000, label: 'In đề cương' },
      { id: 'c2', familyId: 'f', date: '2027-01-02', amount: 50000, label: 'Mua vở' },
      { id: 'x', familyId: 'other', date: '2026-12-05', amount: 999000, label: 'Nhà khác' },
    ]
    return d
  }
  it('cộng vào phiếu tháng, không đếm thành buổi', () => {
    const st = statement(withCharges(), fam(), '2026-12')
    expect(st.charged).toBe(330000)
    expect(st.lines.find((l) => l.chargeId === 'c1')?.label).toBe('In đề cương')
    expect(countText(st.lines)).toBe('2 buổi')
  })
  it('tháng sau mang nợ cũ gồm khoản phát sinh', () => {
    const st = statement(withCharges(), fam(), '2027-01')
    expect(st.opening).toBe(330000)
    expect(st.charged).toBe(50000)
  })
  it('số dư gồm khoản phát sinh, thu nhập dạy thì không', () => {
    const d = withCharges()
    expect(balance(d, fam(), '2027-01-10')).toBe(380000)
    expect(monthLines(d, fam(), '2026-12').reduce((t, l) => t + l.amount, 0)).toBe(300000)
  })
  it('nhà trọn tháng cũng cộng khoản phát sinh', () => {
    expect(statement(withCharges(), fam({ billing: 'monthly', monthlyFee: 1000000 }), '2026-12').charged).toBe(1030000)
  })
  it('dọn dữ liệu cũ: khoản phát sinh dồn vào nợ cũ', async () => {
    const { pruneOld } = await import('@/lib/retention')
    const d = withCharges(); d.families = [fam()]
    const next = pruneOld(d, '2027-01-01')!
    expect(next.charges.map((c) => c.id)).toEqual(['c2'])
    expect(next.families[0].carry).toBe(330000)
    expect(balance(next, next.families[0], '2027-01-10')).toBe(380000)
  })
})

describe('thu theo đợt 2 tuần: phiếu không liệt kê lại buổi đã trả', () => {
  const two = (a: number, b: number) => [{ studentId: 'a', present: true, fee: a }, { studentId: 'b', present: true, fee: b }]
  const one = (id: string, fee: number) => [{ studentId: id, present: true, fee }]
  const sessions = [
    ses({ date: '2026-12-08', start: '18:30', attendees: two(190000, 110000) }),
    ses({ date: '2026-12-11', start: '19:30', attendees: two(100000, 100000) }),
    ses({ date: '2026-12-13', start: '11:30', attendees: two(120000, 110000) }),
    ses({ date: '2026-12-15', start: '18:30', attendees: one('b', 120000) }),
    ses({ date: '2026-12-18', start: '18:30', attendees: two(120000, 110000) }),
    ses({ date: '2026-12-19', start: '12:30', attendees: one('a', 150000) }),
  ]
  const pay = (amount: number, date = '2026-12-16') => ({ id: 'p' + amount, familyId: 'f', date, amount, method: 'bank' as const })

  it('đã trả 850k: chỉ còn 18/12 và 19/12, cần thu vẫn 380k', () => {
    const st = statement(mk(sessions, [pay(850000)]), fam(), '2026-12')
    const v = invoiceView(fam(), st)
    expect(v.lines.map((l) => l.date)).toEqual(['2026-12-18', '2026-12-19'])
    expect(v.settled?.amount).toBe(850000)
    expect(v.settled?.lines).toHaveLength(4)
    expect(v.charged).toBe(380000)
    expect(v.paid).toBe(0)
    expect(v.closing).toBe(380000)
    expect(v.opening + v.charged - v.paid).toBe(st.closing)
  })
  it('trả lẻ không đủ 1 buổi: buổi đó vẫn liệt kê, phần dư ghi "đã nhận thêm"', () => {
    const v = invoiceView(fam(), statement(mk(sessions, [pay(600000)]), fam(), '2026-12'))
    expect(v.settled?.amount).toBe(500000)
    expect(v.lines[0].date).toBe('2026-12-13')
    expect(v.paid).toBe(100000)
    expect(v.opening + v.charged - v.paid).toBe(630000)
  })
  it('còn nợ tháng trước: tiền trả trừ nợ cũ trước', () => {
    const db = mk([ses({ date: '2026-11-20' }), ...sessions], [pay(1000000)])
    const v = invoiceView(fam(), statement(db, fam(), '2026-12'))
    expect(v.settled?.amount).toBe(850000) // 1.000k − 150k nợ cũ
    expect(v.opening).toBe(150000)
    expect(v.opening + v.charged - v.paid).toBe(380000)
  })
  it('trả dư từ trước: không gộp vào tiền nhận mới, giữ dòng trả trước', () => {
    const db = mk([ses({ date: '2026-11-20', attendees: [{ studentId: 'a', present: true, fee: 50000 }] }),
      ses({ date: '2026-12-02', attendees: [{ studentId: 'a', present: true, fee: 200000 }] }),
      ses({ date: '2026-12-09', attendees: [{ studentId: 'a', present: true, fee: 200000 }] })],
      [pay(200000, '2026-11-25'), pay(100000)])
    const st = statement(db, fam(), '2026-12')
    expect(st.opening).toBe(-150000)
    const v = invoiceView(fam(), st)
    expect(v).toBe(st) // 100k nhận mới chưa đủ 1 buổi → phiếu giữ nguyên
    expect(v.closing).toBe(150000)
  })
  it('chưa trả gì, đã trả đủ, hoặc thu trước: giữ nguyên phiếu', () => {
    const st0 = statement(mk(sessions), fam(), '2026-12')
    expect(invoiceView(fam(), st0)).toBe(st0)
    const stAll = statement(mk(sessions, [pay(1230000)]), fam(), '2026-12')
    expect(invoiceView(fam(), stAll)).toBe(stAll)
    const adv = fam({ billing: 'advance' })
    const stAdv = statement(mk(sessions, [pay(850000)]), adv, '2026-12', '2026-12-31')
    expect(invoiceView(adv, stAdv)).toBe(stAdv)
  })
})
