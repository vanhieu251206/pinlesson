import { useSyncExternalStore } from 'react'
import { isConfigured, supabase } from '@/lib/supabase'

/**
 * Cấu hình điều khiển từ trang Admin (bảng app_config trên Supabase).
 * Mở app thì tải về, lưu lại trên máy; mất mạng dùng bản lần trước, chưa có thì dùng DEFAULTS.
 */

export type Tone = 'info' | 'ok' | 'warn'
export type Banner = { on: boolean; text: string; link: string; linkLabel: string; tone: Tone; until: string }
export type Features = {
  feedback: boolean      // mục Góp ý trong Cài đặt
  feedbackNudge: boolean // gợi ý góp ý 1 lần sau ~14 ngày dùng
  donate: boolean        // mục Ủng hộ phát hành app
  donateInStore: boolean // vẫn hiện Ủng hộ trên bản cài từ CH Play/App Store (mặc định TẮT vì chính sách store)
}
export type Goal = { id: string; label: string; amount: number; done: boolean }
export type Entry = { id: string; date: string; label: string; amount: number }
export type Donate = {
  title: string
  message: string
  perks: string           // "Bản cài sẽ có gì", mỗi dòng một ý
  bankBin: string; bankAcc: string; bankHolder: string; memo: string
  goals: Goal[]
  received: Entry[]       // label = tên hiển thị người ủng hộ (để trống = Ẩn danh)
  spent: Entry[]
}
export type AppConfig = { features: Features; banner: Banner; donate: Donate }
export type ConfigKey = keyof AppConfig

export const DEFAULTS: AppConfig = {
  features: { feedback: true, feedbackNudge: true, donate: false, donateInStore: false },
  banner: { on: false, text: '', link: '', linkLabel: '', tone: 'info', until: '' },
  donate: {
    title: 'Ủng hộ phát hành app',
    message: 'Pinlesson miễn phí và sẽ tiếp tục miễn phí. Mình là gia sư, tự làm app một mình. Tiền ủng hộ dùng để trả phí đưa app lên CH Play và App Store, để có bản cài với những tính năng bản web không làm được.',
    perks: 'Tự ghi buổi khi tới nhà học sinh, không cần mở app\nNhắc giờ dạy ổn định hơn, kể cả khi máy tiết kiệm pin\nMở nhanh, dùng được khi mất mạng',
    bankBin: '', bankAcc: '', bankHolder: '', memo: 'UNGHO PINLESSON',
    goals: [
      { id: 'play', label: 'Phí đăng ký CH Play (1 lần)', amount: 650000, done: false },
      { id: 'apple', label: 'Phí Apple Developer (mỗi năm)', amount: 2600000, done: false },
    ],
    received: [], spent: [],
  },
}

const LS = 'pinlesson.config'
const subs = new Set<() => void>()

function merge(raw: unknown): AppConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<ConfigKey, object>>
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
  return {
    features: { ...DEFAULTS.features, ...obj(r.features) },
    banner: { ...DEFAULTS.banner, ...obj(r.banner) },
    donate: { ...DEFAULTS.donate, ...obj(r.donate) },
  } as AppConfig
}

let state: AppConfig = (() => { try { return merge(JSON.parse(localStorage.getItem(LS) || '{}')) } catch { return DEFAULTS } })()

function setState(next: AppConfig) {
  state = next
  try { localStorage.setItem(LS, JSON.stringify(next)) } catch { /* đầy bộ nhớ: bỏ qua */ }
  subs.forEach((f) => f())
}

export const getConfig = () => state
export const useConfig = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, () => state)

/** Tải cấu hình mới nhất. Gọi khi mở app và khi Admin vừa lưu. */
export async function loadConfig() {
  if (!isConfigured) return
  const { data, error } = await supabase.from('app_config').select('key, value')
  if (error || !data) return
  setState(merge(Object.fromEntries(data.map((r) => [r.key, r.value]))))
}

/** Chỉ admin: lưu một nhóm cấu hình (hàm SQL tự kiểm quyền) */
export async function saveConfig<K extends ConfigKey>(key: K, value: AppConfig[K]) {
  const { error } = await supabase.rpc('admin_set_config', { k: key, v: value })
  if (error) throw new Error(/forbidden/.test(error.message) ? 'Không có quyền quản trị' : error.message)
  setState({ ...state, [key]: value })
}

/** Đang chạy trong bản cài từ store (TWA/Capacitor, hoặc build với VITE_STORE=1) */
export function isStoreBuild(): boolean {
  try {
    if (import.meta.env.VITE_STORE === '1' || 'Capacitor' in window) return true
    if (document.referrer.startsWith('android-app://')) sessionStorage.setItem('pinlesson.store', '1')
    return sessionStorage.getItem('pinlesson.store') === '1'
  } catch { return false }
}

/** Hiện mục Ủng hộ không: bật trong Admin, và không phải bản store (trừ khi Admin cho phép) */
export const donateVisible = (c: AppConfig = state) => c.features.donate && (c.features.donateInStore || !isStoreBuild())

/** Banner còn hiệu lực (bật, có chữ, chưa hết hạn, người dùng chưa đóng đúng nội dung này) */
const SEEN = 'pinlesson.bannerSeen'
export function bannerVisible(b: Banner, today: string) {
  if (!b.on || !b.text.trim() || (b.until && b.until < today)) return false
  try { return localStorage.getItem(SEEN) !== b.text } catch { return true }
}
export const dismissBanner = (b: Banner) => { try { localStorage.setItem(SEEN, b.text) } catch { /* bỏ qua */ } }
