import { describe, expect, it } from 'vitest'
import { type AUser, summarize } from '@/lib/adminStats'

const now = new Date('2026-12-20T10:00:00+07:00')
const u = (o: Partial<AUser>): AUser => ({ id: Math.random().toString(36), email: 'a@x.vn', created_at: '2026-12-19T03:00:00Z', last_sign_in_at: null, provider: 'google', updated_at: null, families: 0, students: 0, done: 0, payments: 0, src: null, ...o })

describe('số liệu dashboard quản trị', () => {
  const raw = {
    users: [
      u({ created_at: '2026-12-01T03:00:00Z', updated_at: '2026-12-19T12:00:00Z', families: 3, done: 20, src: 'threads' }), // cũ, còn dùng
      u({ created_at: '2026-12-02T03:00:00Z', updated_at: '2026-12-03T12:00:00Z', families: 1, done: 0 }), // cũ, bỏ
      u({ created_at: '2026-12-19T03:00:00Z', updated_at: '2026-12-20T01:00:00Z', families: 1, done: 1, src: 'threads' }), // mới, dùng thật
    ],
    events: [
      { day: '2026-12-19', name: 'open' as const, src: 'threads', devices: 10 },
      { day: '2026-12-19', name: 'gate' as const, src: 'threads', devices: 6 },
      { day: '2026-12-20', name: 'open' as const, src: '', devices: 2 },
      { day: '2026-10-01', name: 'open' as const, src: 'fb', devices: 50 }, // ngoài 30 ngày
    ],
  }
  const s = summarize(raw, now)
  it('đếm tài khoản, mới 7 ngày, hoạt động', () => {
    expect(s.total).toBe(3)
    expect(s.new7).toBe(1)
    expect(s.wau).toBe(2)
    expect(s.act).toBe(2)
  })
  it('giữ chân: 1/2 người tạo từ hơn 7 ngày trước còn dùng', () => expect(s.retention).toEqual({ kept: 1, of: 2 }))
  it('phễu 30 ngày', () => expect(s.funnel.map((f) => f.value)).toEqual([12, 6, 3, 3, 2]))
  it('theo nguồn: threads đứng đầu', () => {
    expect(s.sources[0]).toEqual({ src: 'threads', opens: 10, users: 2 })
    expect(s.sources.find((x) => x.src === 'fb')).toBeUndefined()
  })
  it('biểu đồ theo ngày đủ 30 cột, ngày cuối là hôm nay', () => {
    expect(s.opens).toHaveLength(30)
    expect(s.opens.at(-1)).toEqual({ day: '2026-12-20', value: 2 })
    expect(s.signups.find((d) => d.day === '2026-12-19')!.value).toBe(1)
  })
})
