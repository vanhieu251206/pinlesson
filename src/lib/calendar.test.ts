import { describe, expect, it } from 'vitest'
import type { Session } from '@/data/types'
import { layoutDay } from '@/components/CalendarGrid'

const s = (id: string, start: string, minutes: number): Session =>
  ({ id, familyId: 'f', date: '2026-12-08', start, minutes, kind: 'regular', status: 'planned', attendees: [] })

describe('xếp làn buổi trùng giờ', () => {
  it('không trùng → mỗi buổi chiếm trọn cột', () => {
    const m = layoutDay([s('a', '17:00', 60), s('b', '18:00', 90)])
    expect(m.get('a')).toEqual({ lane: 0, lanes: 1 })
    expect(m.get('b')).toEqual({ lane: 0, lanes: 1 })
  })
  it('2 buổi chồng nhau → chia đôi', () => {
    const m = layoutDay([s('a', '17:00', 90), s('b', '18:00', 60)])
    expect(m.get('a')).toEqual({ lane: 0, lanes: 2 })
    expect(m.get('b')).toEqual({ lane: 1, lanes: 2 })
  })
  it('buổi sau khi cụm kết thúc quay lại làn 0', () => {
    const m = layoutDay([s('a', '17:00', 90), s('b', '18:00', 60), s('c', '19:00', 60)])
    expect(m.get('c')!.lane).toBe(0)
  })
})
