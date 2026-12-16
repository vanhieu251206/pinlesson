import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Family, Slot, Student } from '@/data/types'
import { emptyDB, ensureSessions, getDB, replaceDB } from '@/data/store'
import { addSession, autoFamilyName, canDelete, saveFamily, saveSlot, waiveMakeup } from '@/data/actions'
import { makeupOwed, statement } from '@/lib/billing'
import { slotFor } from '@/lib/schedule'

const POL = { noticeHours: 12, lateChargePct: 50, makeupOnNotice: true }
const fam = (o: Partial<Family> = {}): Family => ({ id: 'f', name: '', autoName: true, billing: 'advance', monthlyFee: 0, policy: POL, createdAt: '2026-12-09', ...o })
const kid = (o: Partial<Student> = {}): Student => ({ id: 'a', familyId: 'f', name: 'Minh', fee: 400000, status: 'active', ...o })
const slot = (o: Partial<Slot>): Slot => ({ id: 's', familyId: 'f', weekday: 1, start: '18:00', minutes: 90, from: '2026-12-09', members: [{ studentId: 'a', fee: 400000 }], ...o })

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 16, 12, 0)); replaceDB(emptyDB()) })
afterEach(() => vi.useRealTimers())

describe('tên tự ghép từ tên các bé', () => {
  const d = (names: string[]) => ({ families: names.map((n, i) => fam({ id: 'x' + i, name: n })) })
  it('1 bé', () => expect(autoFamilyName(d([]), 'f', [kid()])).toBe('Minh'))
  it('2 bé', () => expect(autoFamilyName(d([]), 'f', [kid(), kid({ id: 'b', name: 'Na' })])).toBe('Minh & Na'))
  it('3 bé', () => expect(autoFamilyName(d([]), 'f', [kid(), kid({ id: 'b', name: 'Na' }), kid({ id: 'c', name: 'Bin' })])).toBe('Minh, Na +1'))
  it('trùng tên nhà khác: thêm lớp', () => expect(autoFamilyName(d(['Minh']), 'f', [kid({ grade: '7' })])).toBe('Minh (lớp 7)'))
  it('trùng tên, chưa có lớp: thêm số', () => expect(autoFamilyName(d(['Minh', 'Minh 2']), 'f', [kid()])).toBe('Minh 3'))
  it('bé đã dừng không tính vào tên', () => expect(autoFamilyName(d([]), 'f', [kid(), kid({ id: 'b', name: 'Na', status: 'stopped' })])).toBe('Minh'))
  it('saveFamily tự đặt tên, đổi theo khi thêm bé', () => {
    saveFamily(fam(), [kid()])
    expect(getDB().families[0].name).toBe('Minh')
    saveFamily(fam(), [kid(), kid({ id: 'b', name: 'Na' })])
    expect(getDB().families[0].name).toBe('Minh & Na')
  })
  it('có tên gọi riêng thì giữ', () => {
    saveFamily(fam({ name: 'Nhà chị Lan', autoName: false }), [kid()])
    expect(getDB().families[0].name).toBe('Nhà chị Lan')
  })
})

describe('tình huống thật: tạo lịch T2, T4 ngày 9/12, đã dạy từ đầu tháng, 400k/buổi, thu trước', () => {
  beforeEach(() => {
    saveFamily(fam(), [kid()])
    saveSlot(slot({ id: 's1', weekday: 1 }))
    saveSlot(slot({ id: 's3', weekday: 3 }))
    ensureSessions()
  })
  const dec = () => statement(getDB(), getDB().families[0], '2026-12', '2026-12-16')

  it('lúc đầu chỉ tính 7 buổi từ 9/12 = 2tr8', () => expect(dec().charged).toBe(2800000))

  it('thêm buổi 2/12 (T4) và 7/12 (T2): tự thành buổi theo lịch, không phát sinh', () => {
    const a = addSession('f', 'extra', '2026-12-02', '18:00', 90, ['a'])
    const b = addSession('f', 'extra', '2026-12-07', '18:00', 90, ['a'])
    const ss = getDB().sessions
    expect(ss.find((s) => s.id === a)).toMatchObject({ kind: 'regular', slotId: 's3', slotDate: '2026-12-02' })
    expect(ss.find((s) => s.id === b)).toMatchObject({ kind: 'regular', slotId: 's1' })
    expect(dec().charged).toBe(3600000) // đủ 9 buổi T2, T4 của tháng 12
    expect(dec().lines.some((l) => l.label.includes('học thêm'))).toBe(false)
    // mở lại app không sinh trùng
    ensureSessions()
    expect(getDB().sessions.filter((s) => s.date === '2026-12-02')).toHaveLength(1)
  })

  it('buổi thêm tay trước ngày bắt đầu lịch thì xoá được, buổi trong lịch thì không', () => {
    const a = addSession('f', 'extra', '2026-12-02', '18:00', 90, ['a'])
    const d = getDB()
    expect(canDelete(d, d.sessions.find((s) => s.id === a)!)).toBe(true)
    expect(canDelete(d, d.sessions.find((s) => s.slotId === 's3' && s.date === '2026-12-09')!)).toBe(false)
  })

  it('ngày đã có buổi theo lịch thì buổi thêm vẫn là học thêm', () => {
    const id = addSession('f', 'extra', '2026-12-09', '20:00', 90, ['a'])
    expect(getDB().sessions.find((s) => s.id === id)?.kind).toBe('extra')
  })

  it('ngày không trùng thứ trong lịch thì vẫn là học thêm', () => {
    expect(slotFor(getDB(), 'f', '2026-12-05')).toBeUndefined()
    const id = addSession('f', 'extra', '2026-12-05', '18:00', 90, ['a'])
    expect(getDB().sessions.find((s) => s.id === id)?.kind).toBe('extra')
  })

  it('dạy bù giữ nguyên loại dù trùng thứ', () => {
    const id = addSession('f', 'makeup', '2026-12-02', '18:00', 90, ['a'])
    expect(getDB().sessions.find((s) => s.id === id)?.kind).toBe('makeup')
  })
})

describe('bắt đầu lịch từ ngày 1 (mặc định mới)', () => {
  it('tạo lại đủ buổi đã qua từ 1/12, tính 9 buổi', () => {
    saveFamily(fam(), [kid()])
    const p1 = saveSlot(slot({ id: 's1', weekday: 1, from: '2026-12-01' }))
    const p3 = saveSlot(slot({ id: 's3', weekday: 3, from: '2026-12-01' }))
    expect(p1.length + p3.length).toBe(4) // 2/12, 7/12, 9/12, 14/12
    expect(statement(getDB(), getDB().families[0], '2026-12', '2026-12-16').charged).toBe(3600000)
  })
})

describe('chuyển từ sổ cũ', () => {
  it('tháng trước còn nợ 500k: phiếu tháng 12 có nợ cũ', () => {
    saveFamily(fam({ carry: 500000 }), [kid()])
    saveSlot(slot({ id: 's1', weekday: 1, from: '2026-12-01' }))
    const st = statement(getDB(), getDB().families[0], '2026-12', '2026-12-16')
    expect(st.opening).toBe(500000)
    expect(st.closing).toBe(500000 + 4 * 400000)
  })
  it('đóng dư 200k: trừ vào tháng này', () => {
    saveFamily(fam({ carry: -200000 }), [kid()])
    expect(statement(getDB(), getDB().families[0], '2026-12', '2026-12-16').opening).toBe(-200000)
  })
})

describe('1 học sinh nhiều môn', () => {
  it('mỗi môn 1 khung, giá riêng; buổi và phiếu ghi tên môn', () => {
    saveFamily(fam({ billing: 'per_session' }), [kid()])
    saveSlot(slot({ id: 'toan', weekday: 1, from: '2026-12-01', subject: 'Toán', members: [{ studentId: 'a', fee: 400000 }] }))
    saveSlot(slot({ id: 'anh', weekday: 5, from: '2026-12-01', subject: 'Anh', members: [{ studentId: 'a', fee: 300000 }] }))
    const ss = getDB().sessions
    expect(ss.filter((s) => s.subject === 'Toán').every((s) => s.attendees[0].fee === 400000)).toBe(true)
    expect(ss.filter((s) => s.subject === 'Anh').every((s) => s.attendees[0].fee === 300000)).toBe(true)
    // buổi Anh thứ 6 ngày 4/12: chốt rồi xem phiếu
    replaceDB({ ...getDB(), sessions: getDB().sessions.map((s) => (s.date === '2026-12-04' ? { ...s, status: 'done' } : s)) })
    const st = statement(getDB(), getDB().families[0], '2026-12', '2026-12-16')
    expect(st.lines.find((l) => l.date === '2026-12-04')).toMatchObject({ label: 'Minh · Anh', amount: 300000 })
  })
  it('thêm buổi trùng thứ của môn Anh: lấy môn + giá của khung Anh', () => {
    saveFamily(fam(), [kid()])
    saveSlot(slot({ id: 'anh', weekday: 5, subject: 'Anh', members: [{ studentId: 'a', fee: 300000 }] }))
    const id = addSession('f', 'extra', '2026-12-04', '18:00', 90, ['a'])
    expect(getDB().sessions.find((s) => s.id === id)).toMatchObject({ kind: 'regular', subject: 'Anh', attendees: [{ fee: 300000 }] })
  })
})

describe('không bù nữa', () => {
  it('bỏ hết nợ bù (từ buổi nghỉ + sổ cũ), buổi nghỉ mới sau đó vẫn tính nợ bình thường', () => {
    saveFamily(fam({ makeupCarry: 2 }), [kid()])
    saveSlot(slot({ id: 's1', weekday: 1, from: '2026-12-01' }))
    const cancel = (date: string) => replaceDB({ ...getDB(), sessions: getDB().sessions.map((s) => (s.date === date ? { ...s, status: 'cancelled' as const, owesMakeup: true } : s)) })
    cancel('2026-12-07')
    expect(makeupOwed(getDB(), 'f')).toBe(3)
    waiveMakeup('f')
    expect(makeupOwed(getDB(), 'f')).toBe(0)
    cancel('2026-12-14')
    expect(makeupOwed(getDB(), 'f')).toBe(1)
  })
})
