import { describe, expect, it } from 'vitest'
import { emptyDB } from '@/data/store'
import type { DB } from '@/data/types'
import { missingSessions, regenerate } from '@/lib/schedule'
import { parseMoney, short } from '@/lib/money'
import { addMinutes, fmtDur } from '@/lib/date'
import { distanceM, nearest } from '@/lib/geo'
import { transferNote } from '@/lib/invoice'

let n = 0
const id = () => 'id' + n++

function base(): DB {
  const d = emptyDB()
  d.families = [{ id: 'f', name: 'Nhà chị Lan', billing: 'per_session', monthlyFee: 0, policy: d.settings.defaultPolicy, createdAt: '2026-12-01' }]
  d.students = [
    { id: 'a', familyId: 'f', name: 'Minh', fee: 150000, status: 'active' },
    { id: 'b', familyId: 'f', name: 'Na', fee: 120000, status: 'active' },
  ]
  // T3 (2) và T5 (4), 2 bé học chung buổi T3
  d.slots = [
    { id: 's1', familyId: 'f', weekday: 2, start: '18:00', minutes: 90, from: '2026-12-01', members: [{ studentId: 'a', fee: 150000 }, { studentId: 'b', fee: 100000 }] },
    { id: 's2', familyId: 'f', weekday: 4, start: '17:00', minutes: 60, from: '2026-12-01', members: [{ studentId: 'b', fee: 120000 }] },
  ]
  return d
}

describe('sinh buổi theo lịch', () => {
  it('đúng thứ, đúng giá chốt', () => {
    const out = missingSessions(base(), '2026-12-01', '2026-12-14', id)
    expect(out.map((s) => s.date).sort()).toEqual(['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10'])
    const tue = out.find((s) => s.date === '2026-12-01')!
    expect(tue.attendees.map((a) => a.fee)).toEqual([150000, 100000])
  })
  it('không sinh trùng, kể cả buổi đã dời ngày', () => {
    const d = base()
    d.sessions = missingSessions(d, '2026-12-01', '2026-12-07', id)
    d.sessions[0].date = '2026-12-05' // dời buổi
    expect(missingSessions(d, '2026-12-01', '2026-12-07', id)).toEqual([])
  })
  it('bé tạm nghỉ bị bỏ khỏi buổi; cả khung chỉ có bé đó thì không sinh', () => {
    const d = base()
    d.students[1].status = 'paused'
    const out = missingSessions(d, '2026-12-01', '2026-12-07', id)
    expect(out).toHaveLength(1)
    expect(out[0].attendees.map((a) => a.studentId)).toEqual(['a'])
  })
  it('tôn trọng ngày hiệu lực from/until', () => {
    const d = base()
    d.slots[0].from = '2026-12-05'
    d.slots[0].until = '2026-12-15'
    const out = missingSessions(d, '2026-12-01', '2026-12-31', id).filter((s) => s.slotId === 's1')
    expect(out.map((s) => s.date)).toEqual(['2026-12-08'])
  })
  it('nhà đã lưu trữ không sinh buổi', () => {
    const d = base()
    d.families[0].archived = true
    expect(missingSessions(d, '2026-12-01', '2026-12-14', id)).toEqual([])
  })
  it('đổi giá: sinh lại buổi chưa đụng, giữ buổi đã dạy', () => {
    const d = base()
    d.sessions = missingSessions(d, '2026-12-01', '2026-12-14', id)
    d.sessions.find((s) => s.date === '2026-12-01')!.status = 'done'
    d.slots[0].members[0].fee = 180000
    const next = regenerate(d, 'f', '2026-12-02', id)
    expect(next.find((s) => s.date === '2026-12-01')!.attendees[0].fee).toBe(150000)
    expect(next.find((s) => s.date === '2026-12-08')!.attendees[0].fee).toBe(180000)
  })
})

describe('tiện ích', () => {
  it('parseMoney', () => {
    expect(parseMoney('150k')).toBe(150000)
    expect(parseMoney('1,5tr')).toBe(1500000)
    expect(parseMoney('1.600.000')).toBe(1600000)
    expect(parseMoney('abc')).toBe(0)
  })
  it('short', () => { expect(short(150000)).toBe('150k'); expect(short(2500000)).toBe('2,5tr') })
  it('addMinutes / fmtDur', () => {
    expect(addMinutes('18:00', 90)).toBe('19:30')
    expect(fmtDur(90)).toBe('1h30')
    expect(fmtDur(120)).toBe('2 tiếng')
  })
  it('khoảng cách và nơi gần nhất', () => {
    expect(Math.round(distanceM(21.0285, 105.8542, 21.0285, 105.8552))).toBeGreaterThan(100)
    const r = nearest([{ lat: 21.0285, lng: 105.8542 }, {}], 21.0286, 105.8543, 150)
    expect(r?.d).toBeLessThan(20)
    expect(nearest([{ lat: 10, lng: 106 }], 21, 105, 150)).toBeNull()
  })
  it('nội dung chuyển khoản không dấu', () => {
    const f = base().families[0]
    expect(transferNote(f, '2026-12')).toBe('HP T12 Nha chi Lan')
  })
})

describe('gom lớp trên lịch', async () => {
  const { groupByTime, groupStatus } = await import('@/lib/schedule')
  const mk = (id: string, date: string, start: string, minutes: number, status: 'planned' | 'done' | 'cancelled' = 'planned') =>
    ({ id, familyId: 'f' + id, date, start, minutes, kind: 'regular', status, attendees: [] }) as import('@/data/types').Session
  it('cùng ngày + giờ + thời lượng mới gom', () => {
    const g = groupByTime([mk('a', '2026-12-10', '18:00', 90), mk('b', '2026-12-10', '18:00', 90), mk('c', '2026-12-10', '18:00', 60), mk('d', '2026-12-11', '18:00', 90)])
    expect(g.map((x) => x.map((s) => s.id))).toEqual([['a', 'b'], ['c'], ['d']])
  })
  it('trạng thái chung', () => {
    expect(groupStatus([mk('a', 'd', 's', 1, 'done'), mk('b', 'd', 's', 1, 'done')])).toBe('done')
    expect(groupStatus([mk('a', 'd', 's', 1, 'done'), mk('b', 'd', 's', 1)])).toBe('planned')
    expect(groupStatus([mk('a', 'd', 's', 1, 'cancelled'), mk('b', 'd', 's', 1, 'cancelled')])).toBe('cancelled')
  })
})
