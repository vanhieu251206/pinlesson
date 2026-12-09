import { describe, expect, it } from 'vitest'
import { emptyDB } from '@/data/store'
import type { DB } from '@/data/types'
import { dueReminders, vnNow } from '@/lib/reminders'

function base(): DB {
  const d = emptyDB()
  d.families = [{ id: 'f', name: 'Nhà chị Lan', billing: 'per_session', monthlyFee: 0, policy: d.settings.defaultPolicy, createdAt: '2026-12-01' }]
  d.students = [
    { id: 'a', familyId: 'f', name: 'Minh', fee: 150000, status: 'active' },
    { id: 'b', familyId: 'f', name: 'Na', fee: 120000, status: 'active' },
  ]
  // Thứ 3 hằng tuần 18:00, 90 phút (15/12/2026 là thứ 3)
  d.slots = [{ id: 's1', familyId: 'f', weekday: 2, start: '18:00', minutes: 90, from: '2026-12-01', members: [{ studentId: 'a', fee: 150000 }, { studentId: 'b', fee: 100000 }] }]
  return d
}
const T = '2026-12-15'
const m = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))

describe('nhắc buổi dạy', () => {
  it('buổi chưa được sinh vẫn nhắc trước giờ dạy, tên học sinh làm tiêu đề', () => {
    const r = dueReminders(base(), T, m('17:50'), 15, false)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ kind: 'before', key: 's1|' + T, title: '18:00 dạy Minh + Na', hash: `#/?slot=s1&d=${T}` })
    expect(r[0].body).toContain('còn 10 phút')
  })

  it('ngoài khung giờ thì không nhắc', () => {
    expect(dueReminders(base(), T, m('17:40'), 15, false)).toHaveLength(0) // còn 20 phút > 15
    expect(dueReminders(base(), T, m('18:30'), 15, false)).toHaveLength(0) // đang dạy
    expect(dueReminders(base(), T, m('22:30'), 15, false)).toHaveLength(0) // hết giờ quá 3 tiếng
    expect(dueReminders(base(), '2026-12-16', m('17:50'), 15, false)).toHaveLength(0) // không có lịch
  })

  it('hết giờ mà chưa chốt thì nhắc chốt, đã chốt hoặc nghỉ thì thôi', () => {
    const d = base()
    d.sessions = [{ id: 'x', familyId: 'f', slotId: 's1', slotDate: T, date: T, start: '18:00', minutes: 90, kind: 'regular', status: 'planned', attendees: [{ studentId: 'a', present: true, fee: 1 }] }]
    const r = dueReminders(d, T, m('19:35'), 15, false)
    expect(r).toEqual([expect.objectContaining({ kind: 'after', key: 'x', title: 'Chốt buổi Minh?', hash: '#/?s=x' })])
    d.sessions[0].status = 'done'
    expect(dueReminders(d, T, m('19:35'), 15, false)).toHaveLength(0)
    d.sessions[0].status = 'cancelled'
    expect(dueReminders(d, T, m('17:50'), 15, false)).toHaveLength(0) // buổi đã huỷ không bị sinh lại
  })

  it('ẩn tên trên màn hình khoá', () => {
    const r = dueReminders(base(), T, m('17:50'), 15, true)
    expect(r[0].title).toBe('Sắp tới buổi dạy 18:00')
    expect(r[0].body).not.toMatch(/Minh|Lan/)
  })

  it('dữ liệu thiếu trường không làm hỏng', () => {
    expect(dueReminders({ version: 1 } as unknown as DB, T, 600, 15, false)).toEqual([])
  })

  it('giờ Việt Nam từ UTC', () => {
    expect(vnNow(Date.UTC(2026, 11, 15, 17, 30))).toEqual({ date: '2026-12-16', min: 30 })
  })
})
