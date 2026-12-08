import { useState } from 'react'
import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react'
import { signIn, signOut, signUp, syncNow, useSync } from '@/data/sync'
import { isConfigured } from '@/lib/supabase'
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
  if (!isConfigured) return null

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
        <Field label="Email"><input className="field" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ban@gmail.com" /></Field>
        <Field label="Mật khẩu"><input className="field" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Ít nhất 6 ký tự" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <button type="submit" className="btn btn-primary" disabled={!ok || busy}>Đăng nhập</button>
          <button type="button" className="btn btn-soft" disabled={!ok || busy} onClick={() => run(async () => {
            const needConfirm = await signUp(email.trim(), pw)
            toast(needConfirm ? 'Đã tạo tài khoản. Mở email, bấm link xác nhận rồi quay lại đăng nhập' : 'Đã tạo tài khoản và đăng nhập')
          })}>Tạo tài khoản</button>
        </div>
      </form>
    </Section>
  )
}
