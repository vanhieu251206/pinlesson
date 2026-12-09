/**
 * Edge Function nhắc buổi dạy (Web Push). Tên hiển thị "remind", đường dẫn thật /functions/v1/rapid-handler.
 * File này là MÃ NGUỒN. Đừng dán file này lên Supabase: chạy `npm run build:remind`
 * để gộp với src/lib/reminders.ts thành index.ts, rồi dán index.ts vào dashboard.
 *
 * 2 cách gọi:
 *  - Cron (header x-cron-secret): tính buổi tới hạn của mọi máy đã bật nhắc rồi gửi.
 *    Trả về { due, sent, removed, failed[] } để xem được lỗi của Apple/Google.
 *  - Gửi thử (Authorization: Bearer <phiên đăng nhập>, body { test: true, endpoint }):
 *    gửi 1 thông báo thử tới máy của chính người đang đăng nhập.
 *
 * Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET. SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY có sẵn.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import type { DB } from '@/data/types'
import { dueReminders, vnNow } from '@/lib/reminders'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void }

interface Sub { endpoint: string; user_id: string; p256dh: string; auth: string; lead_min: number; hide_names: boolean }
interface Fail { svc: string; code?: number; msg: string }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS })

const env = (k: string) => {
  const v = Deno.env.get(k)
  if (!v) throw new Error('Thiếu secret ' + k)
  return v
}
const svc = (endpoint: string) => { try { return new URL(endpoint).host } catch { return '?' } }

async function send(s: Sub, msg: { title: string; body: string; hash: string; tag: string }): Promise<{ ok: true } | ({ ok: false; gone: boolean } & Fail)> {
  try {
    await webpush.sendNotification(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
      JSON.stringify(msg),
      { TTL: 15 * 60, urgency: 'high' },
    )
    return { ok: true }
  } catch (e) {
    const err = e as { statusCode?: number; body?: string; message?: string }
    const code = err.statusCode
    // 404/410: máy đã gỡ app hoặc tắt quyền thông báo → đăng ký hết hạn
    return { ok: false, gone: code === 404 || code === 410, svc: svc(s.endpoint), code, msg: String(err.body || err.message || e).slice(0, 200) }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    webpush.setVapidDetails('https://vanhieu251206.github.io/pinlesson/', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'))
    const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
    const cols = 'endpoint, user_id, p256dh, auth, lead_min, hide_names'

    /* ---------- Gửi thử từ app (người dùng đã đăng nhập) ---------- */
    if (!req.headers.get('x-cron-secret')) {
      const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
      const { data: u } = token ? await sb.auth.getUser(token) : { data: { user: null } }
      if (!u.user) return json({ error: 'forbidden' }, 403)
      const body = await req.json().catch(() => ({})) as { test?: boolean; endpoint?: string }
      if (!body.test) return json({ error: 'bad request' }, 400)
      let q = sb.from('push_subscriptions').select(cols).eq('user_id', u.user.id)
      if (body.endpoint) q = q.eq('endpoint', body.endpoint)
      const { data: subs, error } = await q
      if (error) return json({ error: error.message }, 500)
      if (!subs?.length) return json({ error: 'Máy này chưa bật nhắc (không tìm thấy đăng ký trên server)' }, 404)
      const results = []
      for (const s of subs as Sub[]) {
        const r = await send(s, { title: 'Pinlesson · thông báo thử', body: 'Nhắc buổi dạy đã hoạt động trên máy này ✓', hash: '#/settings', tag: 'test' })
        if (!r.ok && r.gone) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        results.push(r.ok ? { svc: svc(s.endpoint), ok: true } : r)
      }
      return json({ results })
    }

    /* ---------- Cron 5 phút/lần ---------- */
    if (req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'forbidden' }, 403)

    const { data: subs, error } = await sb.from('push_subscriptions').select(cols)
    if (error) return json({ error: error.message }, 500)
    if (!subs?.length) return json({ devices: 0, due: 0, sent: 0 })

    const users = [...new Set(subs.map((s: Sub) => s.user_id))]
    const { data: rows, error: e2 } = await sb.from('pinlesson_db').select('user_id, data').in('user_id', users)
    if (e2) return json({ error: e2.message }, 500)
    const dbOf = new Map<string, DB>((rows ?? []).map((r: { user_id: string; data: DB }) => [r.user_id, r.data]))

    const { data: logs } = await sb.from('push_log').select('endpoint, key, kind').gte('at', new Date(Date.now() - 2 * 86400_000).toISOString())
    const sent = new Set((logs ?? []).map((l: { endpoint: string; key: string; kind: string }) => `${l.endpoint}|${l.key}|${l.kind}`))

    const now = vnNow()
    let due = 0, count = 0
    const gone: string[] = []
    const failed: Fail[] = []
    const done: { endpoint: string; key: string; kind: string }[] = []

    for (const s of subs as Sub[]) {
      const db = dbOf.get(s.user_id)
      if (!db) continue
      for (const r of dueReminders(db, now.date, now.min, s.lead_min, s.hide_names)) {
        if (sent.has(`${s.endpoint}|${r.key}|${r.kind}`)) continue
        due++
        const res = await send(s, { title: r.title, body: r.body, hash: r.hash, tag: `${r.key}|${r.kind}` })
        if (res.ok) { done.push({ endpoint: s.endpoint, key: r.key, kind: r.kind }); count++; continue }
        if (res.gone) { gone.push(s.endpoint); break }
        failed.push({ svc: res.svc, code: res.code, msg: res.msg })
        console.error('push lỗi', res.svc, res.code, res.msg)
      }
    }

    if (gone.length) await sb.from('push_subscriptions').delete().in('endpoint', gone)
    const keep = done.filter((d) => !gone.includes(d.endpoint))
    if (keep.length) {
      const { error: e3 } = await sb.from('push_log').upsert(keep)
      if (e3) failed.push({ svc: 'push_log', msg: e3.message })
    }
    await sb.from('push_log').delete().lt('at', new Date(Date.now() - 3 * 86400_000).toISOString())

    return json({ vn: `${now.date} ${String(Math.floor(now.min / 60)).padStart(2, '0')}:${String(now.min % 60).padStart(2, '0')}`, devices: subs.length, due, sent: count, removed: gone.length, failed: failed.slice(0, 10) })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
