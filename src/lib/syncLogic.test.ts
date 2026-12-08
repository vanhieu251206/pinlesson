import { describe, expect, it } from 'vitest'
import { decide } from '@/lib/syncLogic'

const R = { updated_at: '2026-12-09T03:00:00+00:00' }
describe('quyết định đồng bộ', () => {
  it('mây trống, máy có dữ liệu → đẩy lên', () => expect(decide({ dirty: false }, null, 'u', true)).toBe('push'))
  it('mây trống, máy trống → không làm gì', () => expect(decide({ dirty: false }, null, 'u', false)).toBe('none'))
  it('máy mới đăng nhập, mây có dữ liệu → lấy về, giữ bản cũ dự phòng', () => expect(decide({ dirty: true }, R, 'u', true)).toBe('pull-backup'))
  it('mây không đổi, máy có sửa → đẩy lên', () => expect(decide({ dirty: true, syncedAt: R.updated_at, syncUser: 'u' }, R, 'u', true)).toBe('push'))
  it('mây không đổi, máy không sửa → không làm gì', () => expect(decide({ dirty: false, syncedAt: R.updated_at, syncUser: 'u' }, R, 'u', true)).toBe('none'))
  it('máy khác đã sửa, máy này không sửa → lấy về', () => expect(decide({ dirty: false, syncedAt: '2026-12-08T00:00:00+00:00', syncUser: 'u' }, R, 'u', true)).toBe('pull'))
  it('cả 2 cùng sửa, máy này sửa sau → đẩy lên', () => expect(decide({ dirty: true, editedAt: '2026-12-09T04:00:00Z', syncedAt: 'x', syncUser: 'u' }, R, 'u', true)).toBe('push'))
  it('cả 2 cùng sửa, mây mới hơn → lấy về', () => expect(decide({ dirty: true, editedAt: '2026-12-09T02:00:00Z', syncedAt: 'x', syncUser: 'u' }, R, 'u', true)).toBe('pull-backup'))
})
