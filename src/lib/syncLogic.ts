import type { Meta } from '@/data/store'

export type Decision = 'push' | 'pull' | 'pull-backup' | 'none'

/**
 * Quyết định đồng bộ (cả DB là 1 khối, bản mới hơn thắng):
 * - Máy này lần đầu đăng nhập tài khoản: lấy bản trên mây (giữ bản cũ trên máy làm dự phòng).
 * - Mây không đổi từ lần đồng bộ trước: có sửa thì đẩy lên.
 * - Mây đã đổi (sửa ở máy khác): máy này không sửa gì → lấy về; cả 2 cùng sửa → bản sửa sau cùng thắng.
 */
export function decide(meta: Meta, remote: { updated_at: string } | null, userId: string, localHasData: boolean): Decision {
  if (!remote) return localHasData || meta.dirty ? 'push' : 'none'
  if (meta.syncUser !== userId) return localHasData ? 'pull-backup' : 'pull'
  if (remote.updated_at === meta.syncedAt) return meta.dirty ? 'push' : 'none'
  if (!meta.dirty) return 'pull'
  return Date.parse(meta.editedAt || '') > Date.parse(remote.updated_at) ? 'push' : 'pull-backup'
}
