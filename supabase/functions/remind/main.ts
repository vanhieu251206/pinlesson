/**
 * Edge Function "remind": cron gọi 5 phút/lần, gửi thông báo nhắc buổi dạy (Web Push).
 * File này là MÃ NGUỒN. Đừng dán file này lên Supabase: chạy `npm run build:remind`
 * để gộp với src/lib/reminders.ts thành index.ts, rồi dán index.ts vào dashboard.
 *
 * Secrets cần đặt trong Supabase (Edge Functions → Secrets):
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET
 * SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY do Supabase tự cung cấp.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import type { DB } from '@/data/types'
import { dueReminders, vnNow } from '@/lib/reminders'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void }

interface Sub { endpoint: string; user_id: string; p256dh: string; auth: string; lead_min: number; hide_names: boolean }

const env = (k: string) => {
  const v = Deno.env.get(k)
  if (!v) throw new Error('Thiếu secret ' + k)
  return v
}

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('forbidden', { status: 403 })

  webpush.setVapidDetails('https://vanhieu251206.github.io/pinlesson/', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'))
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

  const { data: subs, error } = await sb.from('push_subscriptions').select('endpoint, user_id, p256dh, auth, lead_min, hide_names')
  if (error) return new Response(error.message, { status: 500 })
  if (!subs?.length) return Response.json({ sent: 0 })

  const users = [...new Set(subs.map((s: Sub) => s.user_id))]
  const { data: rows } = await sb.from('pinlesson_db').select('user_id, data').in('user_id', users)
  const dbOf = new Map<string, DB>((rows ?? []).map((r: { user_id: string; data: DB }) => [r.user_id, r.data]))

  const { data: logs } = await sb.from('push_log').select('endpoint, key, kind').gte('at', new Date(Date.now() - 2 * 86400_000).toISOString())
  const sent = new Set((logs ?? []).map((l: { endpoint: string; key: string; kind: string }) => `${l.endpoint}|${l.key}|${l.kind}`))

  const now = vnNow()
  let count = 0
  const gone: string[] = []
  const done: { endpoint: string; key: string; kind: string }[] = []

  for (const s of subs as Sub[]) {
    const db = dbOf.get(s.user_id)
    if (!db) continue
    for (const r of dueReminders(db, now.date, now.min, s.lead_min, s.hide_names)) {
      if (sent.has(`${s.endpoint}|${r.key}|${r.kind}`)) continue
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: r.title, body: r.body, hash: r.hash, tag: `${r.key}|${r.kind}` }),
          { TTL: 15 * 60, urgency: 'high' },
        )
        done.push({ endpoint: s.endpoint, key: r.key, kind: r.kind })
        count++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        // máy đã gỡ app / tắt quyền thông báo → xoá đăng ký
        if (code === 404 || code === 410) { gone.push(s.endpoint); break }
        console.error('push lỗi', code, (e as Error).message)
      }
    }
  }

  if (gone.length) await sb.from('push_subscriptions').delete().in('endpoint', gone)
  const keep = done.filter((d) => !gone.includes(d.endpoint))
  if (keep.length) await sb.from('push_log').upsert(keep)
  await sb.from('push_log').delete().lt('at', new Date(Date.now() - 3 * 86400_000).toISOString())

  return Response.json({ sent: count, removed: gone.length })
})
