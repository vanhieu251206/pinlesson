import { useEffect, useState } from 'react'
import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react'
import { signIn, signOut, signUp, syncNow, useSync } from '@/data/sync'
import { inAppBrowser, isConfigured, signInWithGoogle, takeOAuthError } from '@/lib/supabase'
import { Badge, Field, Section, useConfirm, useToast } from '@/components/ui'

const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '')

/** Đăng nhập + trạng thái đồng bộ Supabase (trang Cài đặt) */
export function SyncCard() {
  const s = useSync()
  const toast = useToast()
  const confirm = useConfirm()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [mail, setMail] = useState(false)
  useEffect(() => { const e = takeOAuthError(); if (e) toast('Đăng nhập Google chưa được: ' + e, 'err') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!isConfigured) return null
  const embedded = inAppBrowser()

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try { await fn() } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }

  if (s.userId) {
    const badge = s.status === 'syncing' ? <Badge tone="blue">Đang đồng bộ…</Badge>
      : s.status === 'ok' ? <Badge tone="green">Đã đồng bộ {hm(s.at)}</Badge>
        : s.status === 'offline' ? <Badge tone="amber">Mất mạng, sẽ đồng bộ khi có mạng</Badge>
          : s.status === 'error' ? <Badge tone="red">Lỗi đồng bộ</Badge> : null
    return (
      <Section title="Tài khoản & đồng bộ">
        <div className="card space-y-3">
          <div className="flex items-center gap-3">
            <Cloud className="h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold" data-testid="sync-email">{s.email}</div>
              <div className="mt-0.5">{badge}</div>
            </div>
          </div>
          {s.status === 'error' && s.error && <p className="text-[13px] text-red-600 dark:text-red-400">{s.error}</p>}
          <p className="text-[13px] text-muted">Dữ liệu tự lưu lên mây sau mỗi lần sửa. Đăng nhập cùng tài khoản trên máy khác là có đủ dữ liệu.</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-soft" disabled={busy} onClick={() => run(syncNow)}><RefreshCw className="h-4 w-4" /> Đồng bộ ngay</button>
            <button className="btn btn-ghost" disabled={busy} onClick={async () => {
              if (await confirm({ title: 'Đăng xuất?', text: 'Dữ liệu trên máy này vẫn giữ nguyên, chỉ ngừng đồng bộ lên mây.', ok: 'Đăng xuất' })) run(signOut)
            }}><LogOut className="h-4 w-4" /> Đăng xuất</button>
          </div>
        </div>
      </Section>
    )
  }

  const ok = /\S+@\S+\.\S+/.test(email) && pw.length >= 6
  return (
    <Section title="Tài khoản & đồng bộ">
      <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok) run(() => signIn(email.trim(), pw)) }}>
        <div className="flex items-start gap-3">
          <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-muted" />
          <p className="text-[13px] text-muted">Đăng nhập để lưu dữ liệu lên mây: đổi máy hay mất máy vẫn còn, dùng được cả điện thoại lẫn máy tính.</p>
        </div>
        {embedded ? (
          <p className="rounded-xl bg-amber-500/12 p-3 text-[13px] text-amber-800 dark:text-amber-300">
            Bạn đang mở trong app {embedded === 'ios' ? 'Threads/Zalo/Facebook' : 'khác'}, Google không cho đăng nhập ở đây.
            Bấm <b>{embedded === 'ios' ? '⋯ → Mở bằng Safari' : '⋮ → Mở bằng Chrome'}</b> rồi đăng nhập lại.
          </p>
        ) : (
          <button type="button" className="btn btn-soft w-full !bg-white !text-black ring-1 ring-black/10 dark:!bg-white/10 dark:!text-white" disabled={busy} onClick={() => run(signInWithGoogle)}>
            <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Đăng nhập bằng Google
          </button>
        )}
        {!mail ? (
          <button type="button" className="block w-full text-center text-[13px] font-semibold text-primary" onClick={() => setMail(true)}>Dùng email và mật khẩu</button>
        ) : <>
        <Field label="Email"><input className="field" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ban@gmail.com" /></Field>
        <Field label="Mật khẩu"><input className="field" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Ít nhất 6 ký tự" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <button type="submit" className="btn btn-primary" disabled={!ok || busy}>Đăng nhập</button>
          <button type="button" className="btn btn-soft" disabled={!ok || busy} onClick={() => run(async () => {
            const needConfirm = await signUp(email.trim(), pw)
            toast(needConfirm ? 'Đã tạo tài khoản. Mở email, bấm link xác nhận rồi quay lại đăng nhập' : 'Đã tạo tài khoản và đăng nhập')
          })}>Tạo tài khoản</button>
        </div>
        </>}
      </form>
    </Section>
  )
}
