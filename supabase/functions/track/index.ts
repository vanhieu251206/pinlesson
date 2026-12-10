// @ts-nocheck
// Edge Function "track": nhận sự kiện ẩn danh từ trình duyệt, CHẶN SPAM THEO IP, rồi mới ghi vào bảng events.
// FILE VIẾT TAY (không qua `npm run build` như remind). Dán nguyên nội dung này vào
//   Supabase → Edge Functions → tạo function tên "track" → index.ts.
// Deploy với "Verify JWT" = TẮT: người CHƯA đăng nhập cũng phải gọi được (để đếm lượt mở app / thấy màn đăng nhập).
// Vì tắt JWT nên lớp bảo vệ là: kiểm tra dữ liệu chặt + giới hạn theo IP (đã băm) + guard ở DB.
import { createClient } from 'npm:@supabase/supabase-js@2'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS })
const env = (k: string) => { const v = Deno.env.get(k); if (!v) throw new Error('Thiếu secret ' + k); return v }

const NAMES = new Set(['open', 'gate', 'login', 'installed'])
const PLATFORMS = new Set(['ios', 'android', 'desktop'])
const CAP = 30 // tối đa 30 sự kiện / phút / IP (người thật chỉ gửi vài cái; dư sức chặn script spam)

/** Băm IP để KHÔNG lưu IP thô (quyền riêng tư). Chỉ dùng để đếm giới hạn. */
async function hashIp(ip: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip + '|pinlesson'))
  return [...new Uint8Array(d)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: false }, 405)
  try {
    const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

    const body = (await req.json().catch(() => ({}))) as { name?: string; device?: string; src?: string; platform?: string }
    const name = body.name ?? ''
    const device = typeof body.device === 'string' ? body.device : ''
    const src = typeof body.src === 'string' && body.src ? body.src.slice(0, 40) : null
    const platform = PLATFORMS.has(body.platform ?? '') ? body.platform : null
    // Dữ liệu sai: trả ok (để kẻ dò không biết bị chặn), nhưng KHÔNG ghi gì.
    if (!NAMES.has(name) || device.length < 8 || device.length > 64) return json({ ok: true })

    // Giới hạn theo IP: mỗi phút tối đa CAP. Chỉ lưu IP đã băm.
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'na'
    const bucket = `${await hashIp(ip)}:${Math.floor(Date.now() / 60000)}`
    const { data: n } = await sb.rpc('rl_bump', { p_bucket: bucket })
    if (typeof n === 'number' && n > CAP) return json({ ok: true }) // vượt giới hạn: bỏ im lặng
    if (Math.random() < 0.02) await sb.from('rate_limit').delete().lt('at', new Date(Date.now() - 600000).toISOString())

    // Người đã đăng nhập: gắn user_id (dashboard biết nguồn của từng tài khoản). Chưa đăng nhập: để trống.
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    let user_id: string | null = null
    if (token) { const { data } = await sb.auth.getUser(token); user_id = data.user?.id ?? null }

    await sb.from('events').insert({ device, name, src, platform, user_id })
    return json({ ok: true })
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 500)
  }
})
