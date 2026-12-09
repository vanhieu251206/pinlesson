import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Có cấu hình Supabase (file .env.local) hay chưa. Chưa có thì app chỉ lưu trên máy. */
export const isConfigured = Boolean(url && key)

export const supabase = createClient(url || 'http://localhost', key || 'missing', {
  // PKCE: Google trả về ?code=… ; tự đổi lấy phiên trong consumeOAuthRedirect() (HashRouter không hợp với token ở #)
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
})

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
    const { error } = await supabase.auth.exchangeCodeForSession(code!)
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
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
  })
  if (error) throw error
}
