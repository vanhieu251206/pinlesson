import { type ReactNode, Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { LoaderCircle, RefreshCw, ShieldAlert } from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { type AUser, type Raw, activated, lastActive, summarize } from '@/lib/adminStats'
import { Badge, Empty, Screen, Section, Segmented } from '@/components/ui'

// tab phụ tải code khi mở lần đầu → trang Tổng quan hiện nhanh hơn
const Research = lazy(() => import('@/pages/Research').then((m) => ({ default: m.Research })))
const AdminConfig = lazy(() => import('@/pages/AdminConfig').then((m) => ({ default: m.AdminConfig })))
const AdminFeedback = lazy(() => import('@/pages/AdminConfig').then((m) => ({ default: m.AdminFeedback })))
const CACHE = 'pinlesson.adminStats'
const Wait = () => <div className="flex justify-center py-16"><LoaderCircle className="h-7 w-7 animate-spin text-primary" /></div>

function Overview({ raw }: { raw: Raw }) {
  const s = summarize(raw)
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) + '%' : '–')
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Tài khoản" value={s.total} note={`+${s.new7} trong 7 ngày`} />
        <Tile label="Hoạt động 7 ngày" value={s.wau} note={`hôm nay ${s.dau}`} />
        <Tile label="Dùng thật" value={s.act} note={`${pct(s.act, s.total)} số tài khoản · có nhà + đã chốt buổi`} />
        <Tile label="Giữ chân sau 7 ngày" value={s.retention ? pct(s.retention.kept, s.retention.of) : '–'} note={s.retention ? `${s.retention.kept}/${s.retention.of} người còn dùng` : 'chưa đủ 7 ngày'} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Phễu 30 ngày">
          <div className="card space-y-3" data-testid="funnel">
            {s.funnel.map((f, i) => {
              const max = Math.max(1, ...s.funnel.map((x) => x.value))
              return (
                <div key={f.label}>
                  <div className="flex text-[13px]"><span className="flex-1">{f.label}</span>
                    {i > 0 && <span className="text-muted">{pct(f.value, s.funnel[i - 1].value)} bước trước</span>}</div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-5 flex-1"><div className="h-5 rounded-r bg-primary" style={{ width: `${(f.value / max) * 100}%`, minWidth: f.value ? 3 : 0 }} /></div>
                    <span className="w-10 text-right text-[14px] font-semibold tabular">{f.value}</span>
                  </div>
                </div>
              )
            })}
            <p className="text-[12px] text-muted">Mở app và thấy màn đăng nhập tính theo số thiết bị mỗi ngày. Đã cài ra màn hình chính: {s.installed} thiết bị.</p>
          </div>
        </Section>
        <Section title="Theo nguồn (30 ngày)">
          <div className="card !p-0">
            <table className="w-full text-[14px]">
              <thead><tr className="text-left text-[12px] text-muted"><th className="p-3 font-medium">Nguồn (?src=)</th><th className="p-3 text-right font-medium">Mở app</th><th className="p-3 text-right font-medium">Tài khoản</th></tr></thead>
              <tbody>
                {s.sources.map((r) => <tr key={r.src} className="border-t border-black/[.06] dark:border-white/10"><td className="p-3">{r.src}</td><td className="p-3 text-right tabular">{r.opens}</td><td className="p-3 text-right font-semibold tabular">{r.users}</td></tr>)}
                {!s.sources.length && <tr><td colSpan={3} className="p-3 text-center text-muted">Chưa có dữ liệu</td></tr>}
              </tbody>
            </table>
          </div>
        </Section>
      </div>

      <Section title="Loại thiết bị (30 ngày)">
        <div className="card space-y-2.5" data-testid="platforms">
          {s.platforms.map((p) => {
            const sum = s.platforms.reduce((t, x) => t + x.value, 0)
            return (
              <div key={p.label} className="flex items-center gap-3 text-[14px]">
                <span className="w-28 shrink-0">{p.label}</span>
                <div className="h-4 flex-1"><div className="h-4 rounded-r bg-primary" style={{ width: `${(p.value / sum) * 100}%`, minWidth: p.value ? 3 : 0 }} /></div>
                <span className="w-20 shrink-0 text-right tabular"><b>{Math.round((p.value / sum) * 100)}%</b> <span className="text-muted">· {p.value}</span></span>
              </div>
            )
          })}
          {!s.platforms.length && <div className="text-center text-muted">Chưa có dữ liệu</div>}
        </div>
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Thiết bị mở app mỗi ngày"><div className="card"><Columns data={s.opens} unit="thiết bị" /></div></Section>
        <Section title="Tài khoản mới mỗi ngày"><div className="card"><Columns data={s.signups} unit="tài khoản" /></div></Section>
      </div>

      <Section title={`Người dùng · ${s.users.length}`}>
        <div className="list" data-testid="users">
          {s.users.map((u) => <UserRow key={u.id} u={u} />)}
          {!s.users.length && <div className="p-4 text-center text-muted">Chưa có ai đăng ký</div>}
        </div>
      </Section>
    </>
  )
}

/** Dashboard quản trị: chỉ tài khoản có trong bảng admins mới xem được (kiểm tra ở hàm SQL admin_stats) */
export default function Admin() {
  // hiện ngay số liệu lần trước (lưu trong phiên trình duyệt), tải bản mới ở nền
  const [raw, setRaw] = useState<Raw | null>(() => { try { return JSON.parse(sessionStorage.getItem(CACHE) ?? 'null') } catch { return null } })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [tab, setTab] = useState<'overview' | 'research' | 'config' | 'feedback'>(() => (['research', 'config', 'feedback'] as const).find((t) => location.hash.includes(t)) ?? 'overview')
  // tab đã mở thì giữ nguyên (chỉ ẩn), đổi qua lại không dựng lại + không tải lại dữ liệu
  const [seen, setSeen] = useState(() => new Set([tab]))
  const pick = (t: typeof tab) => { setTab(t); setSeen((x) => (x.has(t) ? x : new Set(x).add(t))) }
  const keep = (t: typeof tab, el: ReactNode) => seen.has(t) && <div hidden={tab !== t}><Suspense fallback={<Wait />}>{el}</Suspense></div>
  const load = useCallback(async () => {
    setBusy(true); setErr(null)
    if (import.meta.env.DEV && location.search.includes('demo')) { setRaw(demo()); setBusy(false); return }
    const { data, error } = await supabase.rpc('admin_stats')
    if (error) setErr(/forbidden/.test(error.message) ? 'forbidden' : error.message)
    else { setRaw(data as Raw); try { sessionStorage.setItem(CACHE, JSON.stringify(data)) } catch { /* đầy bộ nhớ: bỏ qua */ } }
    setBusy(false)
  }, [])
  useEffect(() => { load() }, [load])

  const right = <button aria-label="Tải lại" className="btn btn-ghost btn-sm" disabled={busy} onClick={load}><RefreshCw className={'h-4 w-4 ' + (busy ? 'animate-spin' : '')} /></button>
  if (err === 'forbidden') return <Screen title="Quản trị" back="/settings"><Empty icon={<ShieldAlert />} title="Không có quyền" text="Trang này chỉ dành cho quản trị viên." /></Screen>
  if (err && !raw) return <Screen title="Quản trị" back="/settings" right={right}><div className="card text-[14px] text-red-600">Lỗi tải số liệu: {err}</div></Screen>
  return (
    <Screen title="Quản trị" sub="Số liệu người dùng Pinlesson" back="/settings" right={right} wide>
      <div className="max-w-lg"><Segmented label="Trang quản trị" value={tab} onChange={pick} options={[{ v: 'overview', label: 'Tổng quan' }, { v: 'research', label: 'Nghiên cứu' }, { v: 'feedback', label: 'Góp ý' }, { v: 'config', label: 'Cấu hình' }]} /></div>
      {keep('feedback', <AdminFeedback />)}{keep('config', <AdminConfig />)}{keep('research', <Research />)}
      <div hidden={tab !== 'overview'} className="space-y-5">
        {raw ? <Overview raw={raw} /> : <div className="flex justify-center py-16"><LoaderCircle className="h-7 w-7 animate-spin text-primary" /></div>}
      </div>
    </Screen>
  )
}

function Tile({ label, value, note }: { label: string; value: number | string; note: string }) {
  return (
    <div className="card">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-1 text-[28px] leading-none font-bold tabular">{value}</div>
      <div className="mt-1.5 text-[12px] text-muted">{note}</div>
    </div>
  )
}

/** Cột theo ngày, 1 dãy số liệu: cột ≤ 24px, bo 4px đầu cột, lưới mảnh, chạm/rê chuột để xem số */
function Columns({ data, unit }: { data: { day: string; value: number }[]; unit: string }) {
  const [hi, setHi] = useState<number | null>(null)
  const max = Math.max(...data.map((d) => d.value))
  const top = max <= 4 ? 4 : Math.ceil(max / 5) * 5
  const dm = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`
  const cur = hi != null ? data[hi] : null
  return (
    <div>
      <div className="mb-2 h-5 text-[13px]">{cur ? <><b className="tabular">{cur.value}</b> {unit} · {dm(cur.day)}</> : <span className="text-muted">Tổng 30 ngày: <b className="text-current tabular">{data.reduce((t, d) => t + d.value, 0)}</b> {unit}</span>}</div>
      <div className="relative flex h-32 items-end gap-[2px]" onMouseLeave={() => setHi(null)}>
        {[0.5, 1].map((g) => <div key={g} className="pointer-events-none absolute inset-x-0 border-t border-black/[.07] dark:border-white/10" style={{ bottom: `${g * 100}%` }}><span className="absolute -top-2 right-0 translate-x-full pl-1 text-[10px] text-muted tabular">{top * g}</span></div>)}
        {data.map((d, i) => (
          <button key={d.day} aria-label={`${dm(d.day)}: ${d.value} ${unit}`} className="flex h-full flex-1 items-end justify-center"
            onMouseEnter={() => setHi(i)} onFocus={() => setHi(i)} onClick={() => setHi(i)}>
            <span className={'w-full max-w-6 rounded-t-[4px] transition-colors ' + (hi === i ? 'bg-primary' : 'bg-primary/75')}
              style={{ height: `${(d.value / top) * 100}%`, minHeight: d.value ? 2 : 0 }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted tabular"><span>{dm(data[0].day)}</span><span>{dm(data[data.length - 1].day)}</span></div>
    </div>
  )
}

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  return m < 60 ? `${Math.max(1, m)} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`
}

function UserRow({ u }: { u: AUser }) {
  return (
    <div className="flex items-center gap-3 p-3.5">
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{u.email}</div>
        <div className="text-[12px] text-muted">Tạo {new Date(u.created_at).toLocaleDateString('vi-VN')} · {u.provider === 'google' ? 'Google' : 'Email'}{u.platform ? ` · ${({ ios: 'iPhone', android: 'Android', desktop: 'Máy tính' } as Record<string, string>)[u.platform] ?? u.platform}` : ''}{u.src ? ` · từ ${u.src}` : ''} · hoạt động {ago(lastActive(u))}</div>
      </div>
      <div className="shrink-0 text-right text-[12px] text-muted tabular">
        <div>{u.families} nhà · {u.students} bé</div>
        <div>{u.done} buổi · {u.payments} lần thu</div>
      </div>
      {activated(u) ? <Badge tone="green">Dùng thật</Badge> : <Badge>Mới thử</Badge>}
    </div>
  )
}

/** Dữ liệu giả để xem giao diện (chỉ bản dev, URL có ?demo) */
function demo(): Raw {
  const day = (n: number) => new Date(Date.now() - n * 86400000)
  const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  const events: Raw['events'] = []
  for (let i = 0; i < 30; i++) {
    const o = Math.max(0, Math.round(4 + 10 * Math.sin(i / 4) ** 2 + (i > 20 ? 8 : 0)))
    events.push({ day: ymd(day(29 - i)), name: 'open', src: i % 3 ? 'threads' : '', platform: ['android', 'ios', 'android', 'desktop'][i % 4], devices: o }, { day: ymd(day(29 - i)), name: 'gate', src: 'threads', devices: Math.round(o * 0.6) })
  }
  events.push({ day: ymd(day(2)), name: 'installed', src: 'threads', devices: 7 })
  const names = ['thu.ha', 'minhanh.gs', 'tuan.math', 'lan.tutor', 'quang.ly', 'mai.eng', 'hoang.it', 'ngoc.van']
  const users = names.map((n, i) => ({
    id: n, email: n + '@gmail.com', created_at: day(25 - i * 3).toISOString(), last_sign_in_at: day(i).toISOString(), provider: i % 3 ? 'google' : 'email',
    updated_at: i % 4 === 3 ? day(14).toISOString() : day(i % 3).toISOString(), families: i % 4 === 3 ? 1 : 3 + (i % 3), students: 4 + i % 3, done: i % 4 === 3 ? 0 : 12 + i * 3, payments: i % 4 === 3 ? 0 : 3 + i % 2, src: i % 2 ? 'threads' : null,
  }))
  return { users, events }
}
