import { useEffect, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, CircleCheck, Clock, Copy, HandHeart, Rocket, VenetianMask, X } from 'lucide-react'
import { type Donate, type Goal, donateVisible, useConfig } from '@/lib/config'
import { bankName, vietQrUrl } from '@/lib/invoice'
import { fmt } from '@/lib/money'
import { isConfigured, sb } from '@/lib/supabase'
import { Avatar, MoneyInput, NavRow, Sheet, copyText, useToast } from '@/components/ui'

export const sumOf = (xs: { amount: number }[]) => xs.reduce((t, x) => t + (Number(x.amount) || 0), 0)

/**
 * Tiến độ từng mục tiêu. Khoản chọn nền tảng (byGoal) cộng thẳng vào mục tiêu đó;
 * khoản góp chung + phần dư (vượt mục tiêu, hoặc mục tiêu đã bị xoá) chia lần lượt từ trên xuống.
 * Mục đã đánh dấu "đạt" luôn đầy.
 */
export function goalProgress(goals: Goal[], general: number, byGoal: Record<string, number> = {}) {
  let pool = general
  for (const [k, v] of Object.entries(byGoal)) if (!goals.some((g) => g.id === k)) pool += Number(v) || 0
  const direct = goals.map((g) => {
    if (g.done) return g.amount
    const t = Number(byGoal[g.id]) || 0
    const f = Math.min(g.amount, t)
    pool += t - f
    return f
  })
  return goals.map((g, i) => {
    let filled = direct[i]
    if (!g.done) { const add = Math.max(0, Math.min(g.amount - filled, pool)); filled += add; pool -= add }
    return { ...g, filled, pct: g.amount ? Math.round((filled / g.amount) * 100) : 0 }
  })
}

const dm = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')
const ymd = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })

/* ---------- Danh sách đã xác nhận (sao kê công khai), dùng chung cả app ---------- */
type Pub = { total: number; count: number; by_goal?: Record<string, number>; list: { name: string; avatar?: string | null; anon?: boolean; goal?: string | null; amount: number; at: string }[] }
let pub: Pub = { total: 0, count: 0, list: [] }
const subs = new Set<() => void>()
export async function loadDonations() {
  if (!isConfigured) return
  const { data, error } = await (await sb()).rpc('donations_public')
  if (error || !data) return
  pub = data as Pub
  subs.forEach((f) => f())
}
export const useDonationsPublic = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, () => pub)

type Me = { name: string; avatar: string | null }
/** Tên + ảnh Google của người đang đăng nhập (chỉ để xem trước, không gửi đi đâu) */
function useMe(): Me {
  const [me, setMe] = useState<Me>({ name: '', avatar: null })
  useEffect(() => {
    if (!isConfigured) return
    sb().then((c) => c.auth.getSession()).then(({ data }) => {
      const u = data.session?.user
      const m = (u?.user_metadata ?? {}) as Record<string, string | undefined>
      setMe({ name: m.full_name || m.name || u?.email?.split('@')[0] || '', avatar: m.avatar_url || m.picture || null })
    }, () => {})
  }, [])
  return me
}

/** Dòng "xem trước" trông giống một dòng sao kê nhưng viền nét đứt + ghi rõ là xem trước */
function PreviewRow({ name, avatar, anon, amount, note }: { name: string; avatar?: string | null; anon?: boolean; amount?: number; note: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-black/15 p-2.5 dark:border-white/20" data-testid="donate-preview">
      <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{note}</div>
      <div className="flex items-center gap-2.5 text-[14px] opacity-80">
        <Face name={name || '?'} avatar={avatar} anon={anon} size={28} />
        <span className="min-w-0 flex-1 truncate">{name || 'Tên của bạn'}</span>
        {amount != null && <span className="font-semibold tabular">{fmt(amount)}</span>}
      </div>
    </div>
  )
}

/** Ảnh người ủng hộ: ảnh Google nếu công khai, mặt nạ nếu ẩn danh, chữ cái đầu nếu nhập tay */
function Face({ name, avatar, anon, size = 32 }: { name: string; avatar?: string | null; anon?: boolean; size?: number }) {
  const [bad, setBad] = useState(false)
  if (anon) return <span className="flex shrink-0 items-center justify-center rounded-full bg-black/[.06] text-muted dark:bg-white/10" style={{ width: size, height: size }}><VenetianMask className="h-1/2 w-1/2" /></span>
  if (avatar && !bad) return <img src={avatar} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  return <Avatar name={name} size={size} />
}

/** Tổng đã nhận = lệnh đã xác nhận + khoản Admin nhập tay (tiền mặt…) */
const targeted = (p: Pub) => Object.values(p.by_goal ?? {}).reduce((t, v) => t + (Number(v) || 0), 0)
/** Tiến độ: khoản góp chung qua app + khoản nhập tay chia lần lượt; khoản chọn nền tảng cộng thẳng */
export const progressOf = (d: Pick<Donate, 'goals' | 'received'>, p: Pub) => goalProgress(d.goals, p.total - targeted(p) + sumOf(d.received), p.by_goal)

/** Dòng "Ủng hộ phát hành app" trong Cài đặt (ẩn khi Admin tắt hoặc đang ở bản store) */
export function DonateRow() {
  const cfg = useConfig()
  const p = useDonationsPublic()
  const [open, setOpen] = useState(false)
  const on = donateVisible(cfg)
  useEffect(() => { if (on) loadDonations() }, [on])
  // link #/settings?donate (vd từ banner thông báo) → mở thẳng bảng Ủng hộ
  const [q, setQ] = useSearchParams()
  useEffect(() => { if (on && q.has('donate')) { setOpen(true); setQ({}, { replace: true }) } }, [on, q]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!on) return null
  const d = cfg.donate
  const next = progressOf(d, p).find((g) => g.pct < 100)
  return (
    <>
      <NavRow icon={<HandHeart />} label={d.title || 'Ủng hộ phát hành app'} value={next ? `Đã được ${next.pct}% · ${next.label}` : 'Tuỳ tâm, góp phí phát hành app'} onClick={() => setOpen(true)} testId="row-donate" />
      <Sheet opened={open} onClose={() => setOpen(false)} title={d.title || 'Ủng hộ phát hành app'}>
        <DonateBody d={d} />
      </Sheet>
    </>
  )
}

type Mine = { id: number; code: string; amount: number; status: 'pending' | 'sent' | 'confirmed'; created_at: string }
type Pledge = { id: number; code: string; amount: number; status?: 'pending' | 'sent' }

/** Tạo lệnh → hiện QR (đã có số tiền + mã) → "Tôi đã chuyển xong" */
function PledgeBox({ d, preview }: { d: Donate; preview?: boolean }) {
  const toast = useToast()
  const [amount, setAmount] = useState(50000)
  const [show, setShow] = useState(true)
  const open = progressOf(d, useDonationsPublic()).filter((g) => g.pct < 100)
  const [goal, setGoal] = useState<string>(() => open[0]?.id ?? '')
  // luôn chọn một nền tảng còn thiếu (không còn lựa chọn góp chung)
  useEffect(() => { if (open.length && !open.some((g) => g.id === goal)) setGoal(open[0].id) }, [open.map((g) => g.id).join(), goal]) // eslint-disable-line react-hooks/exhaustive-deps
  const [alias, setAlias] = useState('')
  const me = useMe()
  const [pledge, setPledge] = useState<Pledge | null>(null)
  const [last, setLast] = useState<Pledge | null>(null) // lệnh vừa báo chuyển, để mở lại nếu lỡ bấm
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mine, setMine] = useState<Mine[]>([])
  const loadMine = () => { if (!preview && isConfigured) sb().then((c) => c.rpc('my_donations')).then(({ data }) => setMine((data as Mine[]) ?? []), () => {}) }
  useEffect(loadMine, []) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try { await fn() } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }
  const create = () => run(async () => {
    const { data, error } = await (await sb()).rpc('donate_pledge', { p_amount: amount, p_show: show, p_alias: show ? null : alias.trim() || null, p_goal: goal || null })
    if (error) throw new Error(error.message.includes('function') ? 'Tính năng ủng hộ chưa sẵn sàng, thử lại sau nhé' : error.message)
    setPledge(data as Pledge)
  })
  const sent = () => run(async () => {
    const { error } = await (await sb()).rpc('donate_mark_sent', { p_id: pledge!.id })
    if (error) throw new Error(error.message)
    setLast({ ...pledge!, status: 'sent' }); setDone(true); setPledge(null); loadMine()
  })
  const cancel = () => {
    if (!confirm(`Huỷ lệnh ủng hộ ${pledge!.code}? Nếu bạn đã chuyển tiền rồi thì đừng huỷ nhé.`)) return
    run(async () => {
      const { error } = await (await sb()).rpc('donate_cancel', { p_id: pledge!.id })
      if (error) throw new Error(error.message.includes('function') ? 'Chưa huỷ được, thử lại sau nhé' : error.message)
      setPledge(null); loadMine(); toast('Đã huỷ lệnh ủng hộ', 'ok')
    })
  }

  const pending = mine.filter((m) => m.status !== 'confirmed')
  const memo = pledge?.code ?? ''

  if (done) return (
    <div className="card space-y-2 text-center" data-testid="donate-done">
      <CircleCheck className="mx-auto h-10 w-10 text-emerald-500" />
      <p className="text-[15px] font-semibold">Cảm ơn bạn rất nhiều!</p>
      <p className="text-[13px] text-muted">Mình sẽ đối chiếu sao kê ngân hàng và xác nhận trong 1–2 ngày. Sau đó {show ? 'tên bạn' : alias.trim() ? `mật danh “${alias.trim()}”` : 'khoản ủng hộ (Ẩn danh)'} sẽ hiện trong danh sách bên dưới.</p>
      <button className="text-[13px] font-semibold text-primary" onClick={() => setDone(false)}>Ủng hộ thêm</button>
      {last && <button className="block w-full text-[12px] text-muted underline" onClick={() => { setDone(false); setPledge(last) }}>Lỡ bấm khi chưa chuyển? Mở lại mã</button>}
    </div>
  )

  if (pledge) return (
    <div className="card flex flex-col items-center gap-2 text-center" data-testid="donate-qr">
      <div className="text-[13px] text-muted">Quét mã bằng app ngân hàng, số tiền và nội dung đã điền sẵn</div>
      <img src={vietQrUrl(d.bankBin, d.bankAcc, d.bankHolder, pledge.amount, memo)} alt="Mã VietQR ủng hộ" className="h-56 w-56 rounded-xl bg-white p-1" />
      <div className="text-[20px] font-bold tabular">{fmt(pledge.amount)}</div>
      <div className="text-[13px] text-muted">{bankName(d.bankBin)} · {d.bankHolder}</div>
      <button className="flex items-center gap-1.5 text-[16px] font-semibold tabular" onClick={() => copyText(d.bankAcc, toast, 'Đã chép số tài khoản')}>{d.bankAcc}<Copy className="h-4 w-4 text-primary" /></button>
      <button className="flex items-center gap-1.5 text-[14px]" onClick={() => copyText(memo, toast, 'Đã chép nội dung chuyển khoản')}>
        Nội dung: <b className="tabular tracking-wider">{memo}</b><Copy className="h-4 w-4 text-primary" /></button>
      <p className="text-[12px] text-muted">Nhớ giữ đúng nội dung <b>{memo}</b> để mình nhận ra khoản của bạn.</p>
      {pledge.status === 'sent'
        ? <p className="w-full rounded-xl bg-amber-500/10 p-2 text-[12px] text-amber-700 dark:text-amber-300">Bạn đã báo chuyển lệnh này. Nếu chưa chuyển thì quét mã ở trên để chuyển, hoặc huỷ lệnh.</p>
        : <button className="btn btn-primary mt-1 w-full" disabled={busy} onClick={sent}><Check className="h-4 w-4" /> Tôi đã chuyển xong</button>}
      <div className="flex w-full justify-between pt-1">
        <button className="text-[13px] text-muted" disabled={busy} onClick={() => setPledge(null)}>Quay lại</button>
        <button className="text-[13px] text-red-600" disabled={busy} onClick={cancel} data-testid="donate-cancel">Huỷ lệnh này</button>
      </div>
    </div>
  )

  return (
    <div className="card space-y-3" data-testid="donate-form">
      {open.length > 1 && (
        <div role="radiogroup" aria-label="Góp cho nền tảng">
          <span className="lbl">Bạn muốn góp cho</span>
          <div className="flex flex-wrap gap-2">
            {open.map((g) => ({ v: g.id, label: g.label })).map((o) => (
              <button key={o.v || 'all'} type="button" role="radio" aria-checked={goal === o.v} onClick={() => setGoal(o.v)} className={'chip ' + (goal === o.v ? 'chip-on' : '')}>{o.label}</button>
            ))}
          </div>
        </div>
      )}
      <MoneyInput label="Số tiền ủng hộ" value={amount} onChange={setAmount} quick={[20000, 50000, 100000, 200000, 500000]} />
      <div role="radiogroup" aria-label="Cách hiện trong sao kê" className="grid grid-cols-2 gap-2">
        {([true, false] as const).map((v) => (
          <button key={String(v)} type="button" role="radio" aria-checked={show === v} onClick={() => setShow(v)}
            className={'flex items-center gap-2 rounded-2xl p-2.5 text-left ring-1 transition ' + (show === v ? 'bg-primary/[.07] ring-2 ring-primary' : 'ring-black/10 dark:ring-white/15')}>
            {v ? <Face name={me.name || '?'} avatar={me.avatar} size={30} /> : <Face name="" anon size={30} />}
            <span className="min-w-0"><span className="block text-[14px] font-semibold">{v ? 'Công khai' : 'Ẩn danh'}</span>
              <span className="block truncate text-[12px] text-muted">{v ? me.name || 'Tên tài khoản' : 'Ẩn ảnh và tên'}</span></span>
          </button>
        ))}
      </div>
      {!show && <input className="field" maxLength={30} value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="Mật danh (tuỳ chọn), để trống sẽ hiện Ẩn danh" aria-label="Mật danh" />}
      <PreviewRow note="Xem trước: bạn sẽ hiện trong sao kê như sau" name={show ? me.name : alias.trim() || 'Ẩn danh'} avatar={show ? me.avatar : null} anon={!show} amount={amount >= 10000 ? amount : undefined} />
      <button className="btn btn-primary w-full" disabled={preview || busy || amount < 10000} onClick={create}>Tạo mã chuyển khoản</button>
      {amount > 0 && amount < 10000 && <p className="text-[12px] text-red-600">Tối thiểu 10.000đ</p>}
      <p className="text-[12px] text-muted">Đây là ủng hộ tự nguyện, không phải tiền mua gói hay tính năng.</p>
      {pending.length > 0 && (
        <div className="space-y-1 border-t border-black/[.06] pt-2 dark:border-white/10">
          {pending.map((m) => (
            <button key={m.id} type="button" className="flex w-full items-center gap-2 text-left text-[13px]" data-testid="donate-mine"
              onClick={() => setPledge({ id: m.id, code: m.code, amount: m.amount, status: m.status === 'sent' ? 'sent' : 'pending' })}>
              <Clock className="h-3.5 w-3.5 text-amber-500" />
              <span className="flex-1">{fmt(m.amount)} · {m.code}</span>
              <span className="text-muted">{m.status === 'sent' ? 'Đang chờ xác nhận' : 'Chưa bấm chuyển xong'}</span>
              <span className="text-primary">Mở mã</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function DonateBody({ d, preview }: { d: Donate; preview?: boolean }) {
  const p = useDonationsPublic()
  useEffect(() => { loadDonations() }, [])
  const goals = progressOf(d, p)
  const perks = d.perks.split('\n').map((x) => x.trim()).filter(Boolean)
  const hasBank = !!(d.bankBin && d.bankAcc)
  // sao kê: lệnh đã xác nhận + khoản nhập tay, mới nhất lên đầu
  const rows = [
    ...p.list.map((r, i) => ({ id: 'p' + i, name: r.name, avatar: r.avatar, anon: r.anon, goal: d.goals.find((g) => g.id === r.goal)?.label ?? '', amount: r.amount, date: ymd(r.at) })),
    ...d.received.map((r) => ({ id: r.id, name: r.label.trim() || 'Ẩn danh', avatar: null, anon: !r.label.trim(), goal: '', amount: r.amount, date: r.date })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <div className="space-y-4" data-testid="donate">
      <p className="text-[15px] leading-relaxed whitespace-pre-line">{d.message}</p>

      {goals.length > 0 && (
        <div className="card space-y-3">
          {goals.map((g) => (
            <div key={g.id}>
              <div className="flex items-baseline gap-2 text-[14px]">
                <span className="flex-1 font-medium">{g.label}</span>
                {g.pct >= 100 ? <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400"><Check className="h-4 w-4" />Đã đủ</span>
                  : <span className="text-muted tabular">{fmt(g.filled)} / {fmt(g.amount)}</span>}
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[.06] dark:bg-white/10">
                <div className={'h-full rounded-full transition-all ' + (g.pct >= 100 ? 'bg-emerald-500' : 'bg-primary')} style={{ width: `${Math.min(100, g.pct)}%` }} />
              </div>
            </div>
          ))}
          <p className="text-[12px] text-muted">Mỗi khoản được cộng sau khi mình đối chiếu sao kê ngân hàng, nên có thể trễ 1–2 ngày.</p>
        </div>
      )}

      {perks.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[14px] font-semibold"><Rocket className="h-4 w-4 shrink-0 text-primary" />Bản cài sẽ có thêm</div>
          <ul className="space-y-1.5 text-[14px]">{perks.map((x) => <li key={x} className="flex gap-2"><span className="text-primary">•</span>{x}</li>)}</ul>
        </div>
      )}

      {hasBank && <PledgeBox d={d} preview={preview} />}

      {rows.length > 0 && (
        <div>
          <div className="lbl">Sao kê ủng hộ · {rows.length} lượt · {fmt(sumOf(rows))}</div>
          <div className="list text-[14px]" data-testid="donate-list">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-3 px-4 py-2.5"><Face name={r.name} avatar={r.avatar} anon={r.anon} /><span className="min-w-0 flex-1"><span className="block truncate">{r.name}</span>{r.goal && <span className="block truncate text-[12px] text-muted">{r.goal}</span>}</span><span className="shrink-0 text-muted tabular">{r.date.slice(8, 10)}/{r.date.slice(5, 7)}</span><span className="w-24 text-right font-semibold tabular">{fmt(r.amount)}</span></div>
            ))}
          </div>
        </div>
      )}

      {d.spent.length > 0 && (
        <div>
          <div className="lbl">Đã chi · {fmt(sumOf(d.spent))}</div>
          <div className="list text-[14px]">
            {[...d.spent].sort((a, b) => b.date.localeCompare(a.date)).map((r) => (
              <div key={r.id} className="flex gap-3 px-4 py-2.5"><span className="flex-1">{r.label}</span><span className="text-muted tabular">{dm(r.date)}</span><span className="w-24 text-right font-semibold tabular">{fmt(r.amount)}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

const DONORS_HIDDEN = 'pinlesson.donorsHidden'

/** Thẻ "Người ủng hộ" trên màn Hôm nay: tiến độ mục tiêu đang gom + 3 người mới nhất (sao kê công khai).
 *  Người dùng bấm ✕ thì ẩn cho tới khi có thêm người ủng hộ mới. */
export function DonorsCard({ onOpen }: { onOpen: () => void }) {
  const cfg = useConfig()
  const me = useMe()
  const p = useDonationsPublic()
  const on = donateVisible(cfg)
  const [hidden, setHidden] = useState(() => { try { return Number(localStorage.getItem(DONORS_HIDDEN) ?? -1) } catch { return -1 } })
  useEffect(() => { if (on) loadDonations() }, [on])
  const d = cfg.donate
  const count = p.count + d.received.length
  if (!on || hidden >= count) return null
  const goals = progressOf(d, p)
  const next = goals.find((g) => g.pct < 100)
  const latest = [
    ...p.list.map((r) => ({ name: r.name, avatar: r.avatar, anon: r.anon, amount: r.amount, at: ymd(r.at) })),
    ...d.received.map((r) => ({ name: r.label.trim() || 'Ẩn danh', avatar: null, anon: !r.label.trim(), amount: r.amount, at: r.date })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3)
  const hide = () => { try { localStorage.setItem(DONORS_HIDDEN, String(count)) } catch { /* bỏ qua */ } setHidden(count) }
  return (
    <div className="nudge card space-y-3" data-testid="donors-card">
      <div className="flex items-center gap-2">
        <HandHeart className="h-5 w-5 shrink-0 text-primary" />
        <b className="flex-1 text-[15px]">Người ủng hộ Pinlesson{count ? ` · ${count}` : ''}</b>
        <button aria-label="Ẩn thẻ người ủng hộ" onClick={hide} className="-m-1 rounded-full p-1 text-muted hover:text-current"><X className="h-4 w-4" /></button>
      </div>
      {goals.length > 0 && (next ? (
        <div className="space-y-2.5">
          {goals.map((g) => (
            <div key={g.id}>
              <div className="flex text-[13px]"><span className="flex-1 font-medium">{g.label}</span>
                {g.pct >= 100 ? <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400"><Check className="h-3.5 w-3.5" />Đã đủ</span>
                  : <span className="text-muted tabular">{fmt(g.filled)} / {fmt(g.amount)}</span>}</div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/[.06] dark:bg-white/10"><div className={'h-full rounded-full transition-all ' + (g.pct >= 100 ? 'bg-emerald-500' : 'bg-primary')} style={{ width: `${Math.min(100, g.pct)}%` }} /></div>
            </div>
          ))}
        </div>
      ) : <p className="flex items-center gap-1.5 text-[13px] font-semibold text-emerald-600 dark:text-emerald-400"><Check className="h-4 w-4" />Đã đủ phí phát hành, cảm ơn mọi người!</p>)}
      {latest.length ? (
        <div className="space-y-2">
          {latest.map((r, i) => (
            <div key={i} className="flex items-center gap-2.5 text-[14px]">
              <Face name={r.name} avatar={r.avatar} anon={r.anon} size={28} />
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <span className="font-semibold tabular">{fmt(r.amount)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[13px] text-muted">Chưa có ai ủng hộ. Hãy là người đầu tiên giúp Pinlesson lên CH Play và App Store!</p>
          <PreviewRow note="Xem trước: tên bạn sẽ hiện ở đây" name={me.name} avatar={me.avatar} />
        </div>
      )}
      <button className="btn btn-soft btn-sm w-full" onClick={onOpen}><HandHeart className="h-4 w-4" /> {latest.length ? 'Xem tất cả & ủng hộ' : 'Ủng hộ'}</button>
    </div>
  )
}
