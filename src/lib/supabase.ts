import type { SupabaseClient } from '@supabase/supabase-js'

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
export const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Có cấu hình Supabase (file .env.local) hay chưa. Chưa có thì app chỉ lưu trên máy. */
export const isConfigured = Boolean(supabaseUrl && supabaseKey)

/**
 * Lấy client Supabase, tải thư viện ở lần gọi đầu (tách khỏi gói mở app: app ghi dữ liệu trên máy trước,
 * mây chỉ cần sau đó). Dùng: `const { error } = await (await sb()).rpc(...)`.
 */
let client: Promise<SupabaseClient> | null = null
export const sb = () => (client ??= import('@/lib/supabaseClient').then((m) => m.supabase))

const OAUTH_ERR_KEY = 'pinlesson.oauthError'
let once: Promise<void> | null = null

/** Google vừa redirect về (?code=) → đổi lấy phiên rồi xoá query. Chỉ chạy 1 lần khi mở app. */
export function consumeOAuthRedirect(): Promise<void> {
  return (once ??= (async () => {
    const q = new URLSearchParams(location.search)
    const code = q.get('code')
    const err = q.get('error_description') || q.get('error')
    if (!code && !err) return
    history.replaceState(null, '', location.pathname + location.hash)
    if (err) return void localStorage.setItem(OAUTH_ERR_KEY, err)
    const { error } = await (await sb()).auth.exchangeCodeForSession(code!)
    if (error) localStorage.setItem(OAUTH_ERR_KEY, error.message)
  })())
}

/** Lấy (và xoá) lỗi đăng nhập Google lần trước để hiển thị */
export function takeOAuthError(): string | null {
  const e = localStorage.getItem(OAUTH_ERR_KEY)
  if (e) localStorage.removeItem(OAUTH_ERR_KEY)
  return e
}

/** Trình duyệt nhúng (Threads, Zalo, Facebook…): Google chặn đăng nhập ở đây */
export function inAppBrowser(): 'android' | 'ios' | null {
  const ua = navigator.userAgent
  if (!/Barcelona|FBAN|FBAV|FB_IAB|Instagram|Zalo|Line\/|TikTok|musical_ly|Messenger|; wv\)/i.test(ua)) return null
  return /Android/i.test(ua) ? 'android' : 'ios'
}

export async function signInWithGoogle() {
  const { error } = await (await sb()).auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
  })
  if (error) throw error
}
