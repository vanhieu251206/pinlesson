import { describe, expect, it } from 'vitest'
import type { Family } from '@/data/types'
import type { Statement } from '@/lib/billing'
import { closingRows } from '@/lib/invoice'

const POL = { noticeHours: 12, lateChargePct: 50, makeupOnNotice: true }
const fam = (billing: Family['billing']): Family => ({ id: 'f', name: 'Nhà A', billing, monthlyFee: 0, policy: POL, createdAt: '2026-11-01' })
const st = (closing: number): Statement => ({ month: '2026-12', opening: 0, lines: [], charged: 0, paid: 0, closing, refunds: [] })
const due = (rows: ReturnType<typeof closingRows>) => rows.find((r) => r.tone === 'due')?.amount ?? 0

describe('dòng chốt phiếu khớp số trong QR', () => {
  it('gói: còn dư 200k, gói mới 1,6 triệu → cần thanh toán 1,4 triệu', () => {
    const rows = closingRows(fam('package'), st(-200000), { amount: 1400000, pkg: { size: 8, amount: 1600000 } })
    expect(rows.map((r) => r.label)).toEqual(['Còn dư trong gói', 'Gói 8 buổi tiếp theo', 'Cần thanh toán'])
    expect(due(rows)).toBe(1400000)
  })
  it('thu trước: học thêm sau lần thu cuối → cộng vào tháng sau, không đòi ngay', () => {
    const rows = closingRows(fam('advance'), st(200000), { amount: 0 })
    expect(rows).toEqual([{ label: 'Cộng vào tháng sau', amount: 200000, tone: 'ok' }])
  })
  it('thu trước: còn thiếu 100k + học thêm 200k → chỉ đòi 100k', () => {
    const rows = closingRows(fam('advance'), st(300000), { amount: 100000 })
    expect(due(rows)).toBe(100000)
    expect(rows[0]).toMatchObject({ label: 'Cộng vào tháng sau', amount: 200000 })
  })
  it('theo buổi: đủ / dư / còn nợ', () => {
    expect(closingRows(fam('per_session'), st(0), { amount: 0 })[0].label).toBe('Đã thanh toán đủ')
    expect(closingRows(fam('per_session'), st(-50000), { amount: 0 })[0].label).toBe('Dư sang tháng sau')
    expect(due(closingRows(fam('per_session'), st(380000), { amount: 380000 }))).toBe(380000)
  })
})
