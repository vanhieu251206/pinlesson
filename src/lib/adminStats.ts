/** Tính số liệu cho trang quản trị từ kết quả hàm SQL admin_stats() */

export interface AUser {
  id: string; email: string; created_at: string; last_sign_in_at: string | null; provider: string
  updated_at: string | null; families: number; students: number; done: number; payments: number; src: string | null; platform?: string | null
}
export interface AEvent { day: string; name: 'open' | 'gate' | 'login' | 'installed'; src: string; platform?: string; devices: number }
export interface Raw { users: AUser[]; events: AEvent[] }

const DAY = 86400000
const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
/** Lần hoạt động cuối: lần sửa dữ liệu (đồng bộ) hoặc lần đăng nhập, lấy cái mới hơn */
export const lastActive = (u: AUser) => [u.updated_at, u.last_sign_in_at, u.created_at].filter(Boolean).sort().at(-1)!
/** Dùng thật = có ít nhất 1 nhà học sinh và đã chốt ít nhất 1 buổi */
export const activated = (u: AUser) => u.families > 0 && u.done > 0

export function summarize(raw: Raw, now = new Date()) {
  const t = now.getTime()
  const within = (iso: string | null | undefined, days: number) => !!iso && t - Date.parse(iso) <= days * DAY
  const users = [...raw.users].sort((a, b) => lastActive(b).localeCompare(lastActive(a)))

  const total = users.length
  const new7 = users.filter((u) => within(u.created_at, 7)).length
  const dau = users.filter((u) => within(lastActive(u), 1)).length
  const wau = users.filter((u) => within(lastActive(u), 7)).length
  const act = users.filter(activated).length
  // giữ chân: trong số người tạo tài khoản từ hơn 7 ngày trước, bao nhiêu người còn hoạt động 7 ngày qua
  const old = users.filter((u) => !within(u.created_at, 7))
  const kept = old.filter((u) => within(u.updated_at, 7)).length

  // phễu 30 ngày
  const from30 = ymd(new Date(t - 29 * DAY))
  const ev30 = raw.events.filter((e) => e.day >= from30)
  const devices = (n: AEvent['name']) => ev30.filter((e) => e.name === n).reduce((s, e) => s + e.devices, 0)
  const users30 = users.filter((u) => within(u.created_at, 30))
  const funnel = [
    { label: 'Mở app', value: devices('open') },
    { label: 'Thấy màn đăng nhập', value: devices('gate') },
    { label: 'Tạo tài khoản', value: users30.length },
    { label: 'Nhập học sinh', value: users30.filter((u) => u.families > 0).length },
    { label: 'Chốt buổi dạy', value: users30.filter((u) => u.done > 0).length },
  ]

  // theo ngày (30 ngày): thiết bị mở app, tài khoản mới
  const days = Array.from({ length: 30 }, (_, i) => ymd(new Date(t - (29 - i) * DAY)))
  const opens = days.map((d) => ({ day: d, value: raw.events.filter((e) => e.day === d && e.name === 'open').reduce((s, e) => s + e.devices, 0) }))
  const signups = days.map((d) => ({ day: d, value: users.filter((u) => ymd(new Date(u.created_at)) === d).length }))

  // theo nguồn (30 ngày)
  const srcs = new Map<string, { opens: number; users: number }>()
  for (const e of ev30) if (e.name === 'open') { const k = e.src || '(trực tiếp)'; const v = srcs.get(k) ?? { opens: 0, users: 0 }; v.opens += e.devices; srcs.set(k, v) }
  for (const u of users30) { const k = u.src || '(trực tiếp)'; const v = srcs.get(k) ?? { opens: 0, users: 0 }; v.users++; srcs.set(k, v) }
  const sources = [...srcs.entries()].map(([src, v]) => ({ src, ...v })).sort((a, b) => b.users - a.users || b.opens - a.opens)

  // loại thiết bị (30 ngày, theo lượt mở app)
  const PL: Record<string, string> = { ios: 'iPhone / iPad', android: 'Android', desktop: 'Máy tính', '': 'Chưa rõ' }
  const pl = new Map<string, number>()
  for (const e of ev30) if (e.name === 'open') pl.set(e.platform ?? '', (pl.get(e.platform ?? '') ?? 0) + e.devices)
  const platforms = [...pl.entries()].map(([k, v]) => ({ label: PL[k] ?? k, value: v })).sort((a, b) => b.value - a.value)

  return { platforms, total, new7, dau, wau, act, retention: old.length ? { kept, of: old.length } : null, funnel, opens, signups, sources, users,
    installed: raw.events.filter((e) => e.name === 'installed').reduce((s, e) => s + e.devices, 0) }
}
