// @ts-nocheck
// Edge Function "feedback": nhận góp ý từ app, kiểm tra dữ liệu + giới hạn theo tài khoản, rồi ghi vào bảng feedback.
// FILE VIẾT TAY. Dán nguyên nội dung này vào Supabase → Edge Functions → tạo function tên "feedback" → index.ts.
// Deploy với "Verify JWT" = BẬT: chỉ người đã đăng nhập mới gửi được (Cài đặt vốn chỉ vào được khi đã đăng nhập).
// Cần chạy supabase/feedback.sql trước.
import { createClient } from 'npm:@supabase/supabase-js@2'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS })
const env = (k: string) => { const v = Deno.env.get(k); if (!v) throw new Error('Thiếu secret ' + k); return v }

const KINDS = new Set(['bug', 'idea', 'other'])
const CAP = 3 // tối đa 3 góp ý / 10 phút / tài khoản
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: false }, 405)
  try {
    const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
    const { data: u } = await sb.auth.getUser(token)
    const user_id = u.user?.id
    if (!user_id) return json({ ok: false, error: 'Bạn cần đăng nhập để gửi góp ý' }, 401)

    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const kind = KINDS.has(b.kind as string) ? (b.kind as string) : 'other'
    const body = str(b.body, 2000)
    const contact = str(b.contact, 100) || null
    if (body.length < 3) return json({ ok: false, error: 'Nội dung hơi ngắn' }, 400)
    const m = (b.meta && typeof b.meta === 'object' ? b.meta : {}) as Record<string, unknown>
    const meta = { platform: str(m.platform, 20), standalone: m.standalone === true, store: m.store === true, screen: str(m.screen, 20), ua: str(m.ua, 300), path: str(m.path, 60) }

    const bucket = `fb:${user_id}:${Math.floor(Date.now() / 600000)}`
    const { data: n } = await sb.rpc('rl_bump', { p_bucket: bucket })
    if (typeof n === 'number' && n > CAP) return json({ ok: false, error: 'Bạn gửi hơi nhanh, thử lại sau ít phút nhé' }, 429)

    const { error } = await sb.from('feedback').insert({ user_id, kind, body, contact, meta })
    if (error) throw error
    return json({ ok: true })
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 500)
  }
})
