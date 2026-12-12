/** Bật/tắt thông báo nhắc buổi dạy (Web Push) cho máy này. Server: Edge Function "remind". */
import { isStandalone, platform } from '@/lib/device'
import { sb } from '@/lib/supabase'

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export type PushState =
  | 'unsupported' // trình duyệt không hỗ trợ
  | 'need-install' // iPhone/iPad: phải thêm ra màn hình chính trước
  | 'denied' // đã chặn quyền thông báo
  | 'off'
  | 'on'

export interface PushPrefs { lead: number; hideNames: boolean }

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID

async function currentSub() {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function pushState(): Promise<PushState> {
  if (platform() === 'ios' && !isStandalone()) return 'need-install'
  if (!supported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return (await currentSub()) && Notification.permission === 'granted' ? 'on' : 'off'
}

/** Cài đặt nhắc đã lưu trên server cho máy này */
export async function pushPrefs(): Promise<PushPrefs | null> {
  const sub = await currentSub()
  if (!sub) return null
  const { data } = await (await sb()).from('push_subscriptions').select('lead_min, hide_names').eq('endpoint', sub.endpoint).maybeSingle()
  return data ? { lead: data.lead_min, hideNames: data.hide_names } : null
}

const b64 = (s: string) => {
  const p = (s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(p), (c) => c.charCodeAt(0))
}

/** Phải gọi từ thao tác bấm của người dùng (iPhone bắt buộc) */
export async function enablePush(prefs: PushPrefs) {
  if (!supported()) throw new Error('Trình duyệt này chưa hỗ trợ thông báo')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Bạn chưa cho phép thông báo')
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID!) })
  const j = sub.toJSON()
  const { error } = await (await sb()).from('push_subscriptions').upsert({
    endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, lead_min: prefs.lead, hide_names: prefs.hideNames,
  })
  if (error) { await sub.unsubscribe().catch(() => {}); throw new Error('Chưa lưu được: ' + error.message) }
}

export async function savePushPrefs(prefs: PushPrefs) {
  const sub = await currentSub()
  if (!sub) return
  const { error } = await (await sb()).from('push_subscriptions').update({ lead_min: prefs.lead, hide_names: prefs.hideNames }).eq('endpoint', sub.endpoint)
  if (error) throw new Error('Chưa lưu được: ' + error.message)
}

/** Tắt nhắc trên máy này (cũng gọi khi đăng xuất, để người sau dùng máy không nhận thông báo của mình) */
export async function disablePush() {
  if (!supported()) return
  const sub = await currentSub()
  if (!sub) return
  await (await sb()).from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe().catch(() => {})
}

/** Đường dẫn thật của Edge Function nhắc buổi (tên hiển thị "remind", slug "rapid-handler") */
export const REMIND_FN = 'rapid-handler'

/** Gửi 1 thông báo thử tới máy này. Trả về lời báo dễ hiểu; lỗi thì ném Error kèm lý do của Apple/Google. */
export async function testPush(): Promise<string> {
  const sub = await currentSub()
  if (!sub) throw new Error('Máy này chưa bật nhắc')
  const { data, error } = await (await sb()).functions.invoke(REMIND_FN, { body: { test: true, endpoint: sub.endpoint } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? await ctx.json().then((j: { error?: string }) => j.error, () => '') : ''
    throw new Error('Chưa gửi được: ' + (msg || error.message))
  }
  const r = (data as { results?: { ok: boolean; code?: number; msg?: string; gone?: boolean }[] }).results?.[0]
  if (!r) throw new Error('Chưa gửi được: server không trả kết quả')
  if (r.ok) return 'Đã gửi. Thông báo sẽ hiện trong vài giây'
  if (r.gone) throw new Error('Đăng ký của máy này đã hết hạn. Tắt rồi bật lại "Nhắc trên máy này"')
  throw new Error(`Dịch vụ thông báo từ chối (${r.code ?? '?'}): ${r.msg ?? ''}`)
}
