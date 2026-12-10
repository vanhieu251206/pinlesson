import { isConfigured, supabase } from '@/lib/supabase'
import { platform } from '@/lib/device'

/**
 * Đếm sự kiện ẩn danh cho dashboard quản trị: chỉ gửi tên sự kiện, nguồn (?src=) và một mã ngẫu nhiên của trình duyệt.
 * Không gửi tên, số điện thoại hay số tiền. Chỉ chạy ở bản production (không đếm khi dev/test).
 */
export type EventName = 'open' | 'gate' | 'login' | 'installed'

const DEVICE = 'pinlesson.device'
const SRC = 'pinlesson.src'
const SENT = 'pinlesson.sent'
const enabled = () => import.meta.env.PROD && isConfigured && typeof navigator !== 'undefined' && !navigator.webdriver

function device() {
  let id = localStorage.getItem(DEVICE)
  if (!id) { id = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem(DEVICE, id) }
  return id
}

/** Nguồn đến lần đầu (first-touch): ?src=threads trong link */
function source() {
  const q = new URLSearchParams(location.search).get('src')?.slice(0, 40)
  if (q && !localStorage.getItem(SRC)) localStorage.setItem(SRC, q)
  return localStorage.getItem(SRC)
}

/** Gửi 1 sự kiện. once = 'day': mỗi ngày tối đa 1 lần; 'ever': chỉ 1 lần trên máy này */
export function track(name: EventName, once: 'day' | 'ever' = 'day') {
  if (!enabled()) return
  try {
    const sent = JSON.parse(localStorage.getItem(SENT) || '{}') as Record<string, string>
    const key = once === 'day' ? new Date().toLocaleDateString('en-CA') : 'ever'
    if (sent[name] === key) return
    sent[name] = key
    localStorage.setItem(SENT, JSON.stringify(sent))
    // Gửi qua Edge Function "track" (nó chặn spam theo IP rồi mới ghi DB). App KHÔNG ghi thẳng vào bảng events nữa.
    void send({ device: device(), name, src: source(), platform: platform() })
  } catch { /* đếm hỏng không được làm hỏng app */ }
}

async function send(payload: { device: string; name: EventName; src: string | null; platform: string }) {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL as string
    const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string
    const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: anon }
    // Đã đăng nhập thì kèm token để server gắn đúng user_id (dashboard biết nguồn của tài khoản).
    const { data } = await supabase.auth.getSession()
    if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`
    await fetch(`${url}/functions/v1/track`, { method: 'POST', headers, body: JSON.stringify(payload), keepalive: true })
  } catch { /* gửi hỏng không được làm hỏng app */ }
}

/** Gọi khi mở app: lượt mở + đã cài ra màn hình chính chưa */
export function trackOpen() {
  source()
  track('open')
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone
  if (standalone) track('installed', 'ever')
}
