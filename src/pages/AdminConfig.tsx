import { useEffect, useState, type ReactNode } from 'react'
import { Check, Eye, LoaderCircle, Plus, Save, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { type AppConfig, type ConfigKey, type Entry, type Tone, loadConfig, saveConfig, useConfig } from '@/lib/config'
import { BANKS } from '@/lib/invoice'
import { fmt, moneyInput, parseMoney } from '@/lib/money'
import { today } from '@/lib/date'
import { BannerView } from '@/components/Banner'
import { DonateBody, loadDonations, progressOf, sumOf, useDonationsPublic } from '@/components/Donate'
import { Badge, Choice, Field, Section, Sheet, Switch, useToast } from '@/components/ui'

/** Bản nháp của một nhóm cấu hình: sửa thoải mái, bấm Lưu mới gửi lên. */
export function useDraft<K extends ConfigKey>(key: K) {
  const cfg = useConfig()
  const toast = useToast()
  const [draft, setDraft] = useState<AppConfig[K]>(cfg[key])
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(cfg[key])
  // cấu hình trên máy chủ đổi (tải xong) mà chưa sửa gì → cập nhật bản nháp
  useEffect(() => { if (!dirty) setDraft(cfg[key]) }, [cfg[key]]) // eslint-disable-line react-hooks/exhaustive-deps
  const patch = (p: Partial<AppConfig[K]>) => setDraft((d) => ({ ...d, ...p }))
  const save = async () => {
    setBusy(true)
    try { await saveConfig(key, draft); toast('Đã lưu, người dùng thấy ở lần mở app tới', 'ok') } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }
  return { draft, patch, setDraft, dirty, busy, save, reset: () => setDraft(cfg[key]) }
}

export function SaveBar({ dirty, busy, save, reset, blocked }: { dirty: boolean; busy: boolean; save: () => void; reset: () => void; blocked?: boolean }) {
  return (
    <div className="flex gap-2 pt-1">
      {dirty && <button className="btn btn-ghost flex-1" disabled={busy} onClick={reset}>Huỷ thay đổi</button>}
      <button className="btn btn-primary flex-1" disabled={!dirty || busy || blocked} onClick={save}><Save className="h-4 w-4" /> {dirty ? 'Lưu' : 'Đã lưu'}</button>
    </div>
  )
}

const Card = ({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) => (
  <Section title={title}><div className="card space-y-3">{sub && <p className="text-[13px] text-muted">{sub}</p>}{children}</div></Section>
)

/** Tab Cấu hình trong trang Admin */
export function AdminConfig() {
  useEffect(() => { loadConfig() }, [])
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div className="space-y-4"><FeaturesCard /><BannerCard /></div>
      <div className="space-y-4"><DonationQueue /><DonateCard /></div>
    </div>
  )
}

function FeaturesCard() {
  const d = useDraft('features')
  const f = d.draft
  return (
    <Card title="Bật / tắt tính năng" sub="Áp dụng cho mọi người dùng ở lần mở app tới.">
      <Switch on={f.feedback} onChange={(v) => d.patch({ feedback: v })} label="Góp ý" sub="Mục Góp ý trong Cài đặt" />
      <Switch on={f.feedbackNudge} onChange={(v) => d.patch({ feedbackNudge: v })} label="Gợi ý góp ý" sub="Hiện 1 lần trên màn Hôm nay sau ~14 ngày dùng" />
      <Switch on={f.donate} onChange={(v) => d.patch({ donate: v })} label="Ủng hộ phát hành app" sub="Mục Ủng hộ trong Cài đặt (bản web)" />
      <Switch on={f.donateInStore} onChange={(v) => d.patch({ donateInStore: v })} label="Hiện Ủng hộ cả trên bản store"
        sub={<span className={f.donateInStore ? 'text-amber-600 dark:text-amber-400' : ''}>Nên để TẮT: CH Play và App Store không cho nhận tiền ngoài hệ thống của họ</span>} />
      <SaveBar {...d} />
    </Card>
  )
}

const TONES: { v: Tone; label: string }[] = [{ v: 'info', label: 'Tin' }, { v: 'ok', label: 'Vui' }, { v: 'warn', label: 'Lưu ý' }]

function BannerCard() {
  const d = useDraft('banner')
  const b = d.draft
  const badLink = !!b.link && !/^(https?:\/\/|#\/)/.test(b.link)
  return (
    <Card title="Banner thông báo" sub="Hiện trên màn Hôm nay. Người dùng đóng thì không hiện lại, trừ khi bạn đổi nội dung.">
      <Switch on={b.on} onChange={(v) => d.patch({ on: v })} label="Đang hiện" />
      <Field label="Nội dung"><textarea className="field min-h-20" maxLength={300} value={b.text} onChange={(e) => d.patch({ text: e.target.value })} placeholder="Sắp có bản Android, đăng ký dùng thử sớm nhé!" /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Link (tuỳ chọn)" hint={badLink ? <span className="text-red-600">Phải bắt đầu bằng https:// hoặc #/</span> : undefined}>
          <input className="field" value={b.link} onChange={(e) => d.patch({ link: e.target.value.trim() })} placeholder="https://… hoặc #/settings" />
        </Field>
        <Field label="Chữ trên link"><input className="field" maxLength={40} value={b.linkLabel} onChange={(e) => d.patch({ linkLabel: e.target.value })} placeholder="Xem thêm" /></Field>
      </div>
      <Field label="Màu"><Choice value={b.tone} onChange={(v) => d.patch({ tone: v })} options={TONES} /></Field>
      <Field label="Tự ẩn sau ngày (tuỳ chọn)"><input type="date" className="field" value={b.until} onChange={(e) => d.patch({ until: e.target.value })} /></Field>
      {b.text.trim() && <div><div className="mb-1.5 text-[12px] text-muted">Xem trước</div><BannerView b={b} /></div>}
      <SaveBar {...d} blocked={badLink || (b.on && !b.text.trim())} />
    </Card>
  )
}

const rid = () => Math.random().toString(36).slice(2, 10)
const Money = ({ value, onChange, ph = '0' }: { value: number; onChange: (n: number) => void; ph?: string }) => (
  <input className="field text-right tabular" inputMode="numeric" value={moneyInput(value)} placeholder={ph} onChange={(e) => onChange(parseMoney(e.target.value) || 0)} />
)
const Del = ({ onClick }: { onClick: () => void }) => (
  <button aria-label="Xoá dòng" onClick={onClick} className="shrink-0 rounded-full p-2 text-muted hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
)

/** Sổ nhận / sổ chi: mỗi dòng ngày + nội dung + số tiền */
function Ledger({ rows, onChange, ph, add }: { rows: Entry[]; onChange: (r: Entry[]) => void; ph: string; add: string }) {
  const set = (id: string, p: Partial<Entry>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r)))
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-1.5">
          <input type="date" className="field !w-[9.5rem] shrink-0 !px-2" value={r.date} onChange={(e) => set(r.id, { date: e.target.value })} />
          <input className="field min-w-0 flex-1" maxLength={60} value={r.label} placeholder={ph} onChange={(e) => set(r.id, { label: e.target.value })} />
          <div className="w-28 shrink-0"><Money value={r.amount} onChange={(n) => set(r.id, { amount: n })} /></div>
          <Del onClick={() => onChange(rows.filter((x) => x.id !== r.id))} />
        </div>
      ))}
      <button className="btn btn-soft btn-sm" onClick={() => onChange([...rows, { id: rid(), date: today(), label: '', amount: 0 }])}><Plus className="h-4 w-4" /> {add}</button>
    </div>
  )
}

function DonateCard() {
  const d = useDraft('donate')
  const x = d.draft
  const [preview, setPreview] = useState(false)
  const pub = useDonationsPublic()
  const got = sumOf(x.received) + pub.total
  const prog = progressOf(x, pub)
  const setGoal = (id: string, p: Partial<AppConfig['donate']['goals'][number]>) => d.patch({ goals: x.goals.map((g) => (g.id === id ? { ...g, ...p } : g)) })
  return (
    <Card title="Quỹ phát hành app" sub="Bật/tắt mục này ở phần Bật / tắt tính năng. Khoản chuyển qua app được cộng khi bạn xác nhận ở mục Ủng hộ chờ xác nhận.">
      <Field label="Tiêu đề"><input className="field" maxLength={60} value={x.title} onChange={(e) => d.patch({ title: e.target.value })} /></Field>
      <Field label="Lời nhắn"><textarea className="field min-h-28" maxLength={800} value={x.message} onChange={(e) => d.patch({ message: e.target.value })} /></Field>
      <Field label="Bản cài sẽ có thêm (mỗi dòng một ý)"><textarea className="field min-h-20" maxLength={600} value={x.perks} onChange={(e) => d.patch({ perks: e.target.value })} /></Field>

      <div className="lbl !mb-0 pt-1">Mục tiêu (số nhận được chia lần lượt từ trên xuống)</div>
      {x.goals.map((g, i) => (
        <div key={g.id} className="flex items-center gap-1.5">
          <input className="field min-w-0 flex-1" maxLength={60} value={g.label} placeholder="Phí CH Play" onChange={(e) => setGoal(g.id, { label: e.target.value })} />
          <div className="w-28 shrink-0"><Money value={g.amount} onChange={(n) => setGoal(g.id, { amount: n })} /></div>
          <button className={'chip shrink-0 !px-2.5 ' + (g.done ? 'chip-on' : '')} aria-pressed={g.done} onClick={() => setGoal(g.id, { done: !g.done })}>Đạt</button>
          <Del onClick={() => d.patch({ goals: x.goals.filter((y) => y.id !== g.id) })} />
          <span className="w-10 shrink-0 text-right text-[12px] text-muted tabular">{prog[i]?.pct ?? 0}%</span>
        </div>
      ))}
      <button className="btn btn-soft btn-sm" onClick={() => d.patch({ goals: [...x.goals, { id: rid(), label: '', amount: 0, done: false }] })}><Plus className="h-4 w-4" /> Thêm mục tiêu</button>

      <div className="lbl !mb-0 pt-1">Đã nhận · {fmt(got)} <span className="font-normal">(qua app {fmt(pub.total)} + nhập tay {fmt(sumOf(x.received))})</span></div>
      <Ledger rows={x.received} onChange={(r) => d.patch({ received: r })} ph="Tên hiển thị (trống = Ẩn danh)" add="Thêm khoản nhập tay" />
      <p className="text-[12px] text-muted">Nhập tay cho tiền mặt hoặc khoản nhận ngoài app. Chỉ ghi tên khi người đó đồng ý hiện công khai.</p>

      <div className="lbl !mb-0 pt-1">Đã chi · {fmt(sumOf(x.spent))}</div>
      <Ledger rows={x.spent} onChange={(r) => d.patch({ spent: r })} ph="Phí CH Play 25 USD" add="Thêm khoản chi" />

      <div className="lbl !mb-0 pt-1">Tài khoản nhận</div>
      <select className="field" value={x.bankBin} onChange={(e) => d.patch({ bankBin: e.target.value })}>
        <option value="">Chọn ngân hàng</option>
        {BANKS.map((b) => <option key={b.bin} value={b.bin}>{b.name}</option>)}
      </select>
      <div className="grid grid-cols-2 gap-2">
        <input className="field" inputMode="numeric" placeholder="Số tài khoản" value={x.bankAcc} onChange={(e) => d.patch({ bankAcc: e.target.value.replace(/\s/g, '') })} />
        <input className="field uppercase" placeholder="TÊN CHỦ TK" value={x.bankHolder} onChange={(e) => d.patch({ bankHolder: e.target.value.toUpperCase() })} />
      </div>

      <button className="btn btn-ghost w-full" onClick={() => setPreview(true)}><Eye className="h-4 w-4" /> Xem như người dùng</button>
      <SaveBar {...d} />
      <Sheet opened={preview} onClose={() => setPreview(false)} title={x.title}><DonateBody d={x} preview /></Sheet>
    </Card>
  )
}

type FB = { id: number; at: string; kind: 'bug' | 'idea' | 'other'; body: string; contact: string | null; email: string | null; status: 'new' | 'done'; meta: { platform?: string; standalone?: boolean; store?: boolean; screen?: string; ua?: string; path?: string } }
const KIND_LABEL = { bug: 'Lỗi', idea: 'Tính năng', other: 'Khác' } as const
const KIND_TONE = { bug: 'red', idea: 'blue', other: 'gray' } as const

/** Tab Góp ý trong Admin: lọc theo loại / trạng thái, đánh dấu đã xử lý */
export function AdminFeedback() {
  const toast = useToast()
  const [rows, setRows] = useState<FB[] | null>(null)
  const [err, setErr] = useState('')
  const [kind, setKind] = useState<'all' | FB['kind']>('all')
  const [status, setStatus] = useState<'new' | 'done' | 'all'>('new')
  const load = async () => {
    const { data, error } = await supabase.rpc('admin_feedback')
    if (error) setErr(/does not exist|Could not find/.test(error.message) ? 'Chưa chạy supabase/feedback.sql' : error.message)
    else { setErr(''); setRows(data as FB[]) }
  }
  useEffect(() => { load() }, [])
  const mark = async (r: FB) => {
    const next = r.status === 'new' ? 'done' : 'new'
    setRows((xs) => xs && xs.map((x) => (x.id === r.id ? { ...x, status: next } : x)))
    const { error } = await supabase.rpc('admin_feedback_set', { p_id: r.id, p_status: next })
    if (error) { toast(error.message, 'err'); load() }
  }
  if (err) return <div className="card text-[14px] text-red-600">{err}</div>
  if (!rows) return <div className="flex justify-center py-16"><LoaderCircle className="h-7 w-7 animate-spin text-primary" /></div>
  const list = rows.filter((r) => (kind === 'all' || r.kind === kind) && (status === 'all' || r.status === status))
  const count = (k: FB['kind']) => rows.filter((r) => r.kind === k && r.status === 'new').length
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Choice value={status} onChange={setStatus} options={[{ v: 'new', label: `Chưa xử lý · ${rows.filter((r) => r.status === 'new').length}` }, { v: 'done', label: 'Đã xử lý' }, { v: 'all', label: 'Tất cả' }]} />
        <Choice value={kind} onChange={setKind} options={[{ v: 'all', label: 'Mọi loại' }, { v: 'bug', label: `Lỗi · ${count('bug')}` }, { v: 'idea', label: `Tính năng · ${count('idea')}` }, { v: 'other', label: `Khác · ${count('other')}` }]} />
      </div>
      <div className="list">
        {list.map((r) => (
          <div key={r.id} className={'space-y-1.5 p-4 ' + (r.status === 'done' ? 'opacity-60' : '')} data-testid="feedback-item">
            <div className="flex items-center gap-2 text-[12px] text-muted">
              <Badge tone={KIND_TONE[r.kind]}>{KIND_LABEL[r.kind]}</Badge>
              <span className="min-w-0 flex-1 truncate">{new Date(r.at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })} · {r.email ?? 'tài khoản đã xoá'}</span>
              <button className={'chip shrink-0 !py-1 ' + (r.status === 'done' ? 'chip-on' : '')} onClick={() => mark(r)}>{r.status === 'done' ? <><Check className="inline h-3.5 w-3.5" /> Đã xử lý</> : 'Đánh dấu xong'}</button>
            </div>
            <p className="text-[15px] whitespace-pre-line">{r.body}</p>
            <div className="text-[12px] text-muted">
              {r.contact && <span className="mr-2 font-semibold text-current">Liên hệ: {r.contact}</span>}
              {[r.meta.platform, r.meta.store ? 'bản store' : r.meta.standalone ? 'đã cài' : 'trình duyệt', r.meta.screen, r.meta.path].filter(Boolean).join(' · ')}
              {r.meta.ua && <details className="mt-0.5"><summary className="cursor-pointer">Trình duyệt</summary><span className="break-all">{r.meta.ua}</span></details>}
            </div>
          </div>
        ))}
        {!list.length && <div className="p-6 text-center text-muted">Không có góp ý nào</div>}
      </div>
    </div>
  )
}

type Don = { id: number; code: string; name: string | null; email: string | null; avatar: string | null; alias: string | null; goal: string | null; amount: number; pledged: number | null; source: string | null; show_name: boolean; status: 'pending' | 'sent' | 'confirmed' | 'rejected' | 'cancelled'; created_at: string; sent_at: string | null; confirmed_at: string | null }
const DON_LABEL = { sent: 'Chờ xác nhận', pending: 'Chưa bấm xong', confirmed: 'Đã xác nhận', rejected: 'Đã từ chối', cancelled: 'Người dùng huỷ' } as const

/** Hàng chờ ủng hộ: đối chiếu sao kê ngân hàng theo mã UH…, bấm Xác nhận để hiện trong danh sách công khai */
function DonationQueue() {
  const toast = useToast()
  const goals = useConfig().donate.goals
  const [rows, setRows] = useState<Don[] | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Don['status']>('sent')
  const [adding, setAdding] = useState(false)
  const load = async () => {
    const { data, error } = await supabase.rpc('admin_donations')
    if (error) setErr(/does not exist|Could not find/.test(error.message) ? 'Chưa chạy supabase/donations.sql' : error.message)
    else { setErr(''); setRows(data as Don[]) }
  }
  useEffect(() => { load() }, [])
  const set = async (r: Don, status: Don['status']) => {
    setRows((xs) => xs && xs.map((x) => (x.id === r.id ? { ...x, status } : x)))
    const { error } = await supabase.rpc('admin_donation_set', { p_id: r.id, p_status: status })
    if (error) { toast(error.message, 'err'); load() } else { loadDonations(); if (status === 'confirmed') toast('Đã xác nhận, tên đã hiện trong sao kê', 'ok') }
  }
  const editAmount = async (r: Don) => {
    const raw = prompt(`Số tiền thật nhận được cho ${r.code} (theo sao kê):`, String(r.amount))
    if (raw == null) return
    const amount = parseMoney(raw)
    if (!amount || amount < 1000) { toast('Số tiền không hợp lệ', 'err'); return }
    if (amount === r.amount) return
    setRows((xs) => xs && xs.map((x) => (x.id === r.id ? { ...x, amount, pledged: x.pledged ?? x.amount } : x)))
    const { error } = await supabase.rpc('admin_donation_amount', { p_id: r.id, p_amount: amount })
    if (error) { toast(/Could not find/.test(error.message) ? 'Chạy lại supabase/donations.sql trước' : error.message, 'err'); load() }
    else { loadDonations(); toast('Đã sửa số tiền', 'ok') }
  }
  const del = async (r: Don) => {
    if (!confirm(`Xoá hẳn khoản nhập tay ${fmt(r.amount)} của ${r.name || r.alias || 'Ẩn danh'}?`)) return
    setRows((xs) => xs && xs.filter((x) => x.id !== r.id))
    const { error } = await supabase.rpc('admin_donation_delete', { p_id: r.id })
    if (error) { toast(error.message, 'err'); load() } else loadDonations()
  }
  const n = (s: Don['status']) => rows?.filter((r) => r.status === s).length ?? 0
  const list = rows?.filter((r) => r.status === tab) ?? []
  const t = (iso: string | null) => (iso ? new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '')
  return (
    <Card title={`Ủng hộ chờ xác nhận${n('sent') ? ' · ' + n('sent') : ''}`} sub="Mở sao kê ngân hàng, tìm đúng mã UH… và số tiền, rồi bấm Xác nhận.">
      {err ? <p className="text-[14px] text-red-600">{err}</p> : !rows ? <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-primary" /> : <>
        <button className="btn btn-soft btn-sm w-full" onClick={() => setAdding(true)} data-testid="donation-add"><Plus className="h-4 w-4" /> Thêm người ủng hộ (nhận ngoài app)</button>
        <Sheet opened={adding} onClose={() => setAdding(false)} title="Thêm người ủng hộ">
          <AddDonor goals={goals} onDone={() => { setAdding(false); setTab('confirmed'); load(); loadDonations() }} />
        </Sheet>
        <Choice value={tab} onChange={setTab} options={(['sent', 'pending', 'confirmed', 'rejected', 'cancelled'] as const).map((s) => ({ v: s, label: `${DON_LABEL[s]} · ${n(s)}` }))} />
        <div className="list">
          {list.map((r) => (
            <div key={r.id} className="space-y-1.5 p-3.5" data-testid="donation-item">
              <div className="flex items-baseline gap-2">
                <b className="tabular tracking-wider">{r.code}</b>
                <span className="text-[12px] text-muted">{r.goal ? goals.find((g) => g.id === r.goal)?.label ?? 'mục tiêu đã xoá' : 'Góp chung'}</span>
                <button className="flex-1 text-right text-[17px] font-bold tabular" title="Sửa số tiền" onClick={() => editAmount(r)}>{fmt(r.amount)}</button>
              </div>
              {r.pledged != null && r.pledged !== r.amount && <div className="text-right text-[12px] text-amber-600">Lệnh tạo {fmt(r.pledged)}, đã sửa theo sao kê</div>}
              <div className="text-[13px] text-muted">{r.name || '—'}{r.show_name ? ' · công khai' : ` · ẩn danh${r.alias ? `, mật danh “${r.alias}”` : ''}`} · {r.source ? <b className="text-current">Nhập tay: {r.source}</b> : r.email ?? 'tài khoản đã xoá'}</div>
              <div className="text-[12px] text-muted">Tạo {t(r.created_at)}{r.sent_at ? ` · báo chuyển ${t(r.sent_at)}` : ''}{r.confirmed_at ? ` · xác nhận ${t(r.confirmed_at)}` : ''}</div>
              <div className="flex gap-2 pt-0.5">
                {r.status !== 'confirmed' && <button className="btn btn-primary btn-sm flex-1" onClick={() => set(r, 'confirmed')}><Check className="h-4 w-4" /> Xác nhận</button>}
                {(r.status === 'sent' || r.status === 'pending') && <button className="btn btn-ghost btn-sm flex-1" onClick={() => set(r, 'rejected')}>Không thấy tiền</button>}
                {r.status !== 'pending' && r.status !== 'sent' && <button className="btn btn-ghost btn-sm flex-1" onClick={() => set(r, 'sent')}>Đưa về chờ</button>}
                <button className="btn btn-ghost btn-sm" onClick={() => editAmount(r)}>Sửa tiền</button>
                {r.source && <Del onClick={() => del(r)} />}
              </div>
            </div>
          ))}
          {!list.length && <div className="p-5 text-center text-[14px] text-muted">Không có khoản nào</div>}
        </div>
      </>}
    </Card>
  )
}

/** Form Admin tự thêm người ủng hộ nhận ngoài app → vào thẳng sao kê (đã xác nhận) */
function AddDonor({ goals, onDone }: { goals: AppConfig['donate']['goals']; onDone: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [anon, setAnon] = useState(false)
  const [amount, setAmount] = useState(0)
  const [goal, setGoal] = useState(goals.find((g) => !g.done)?.id ?? '')
  const [at, setAt] = useState(today())
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const ok = amount >= 1000 && (anon || name.trim())
  const save = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('admin_donation_add', { p_name: name, p_amount: amount, p_anon: anon, p_goal: goal || null, p_at: at || null, p_source: source })
    setBusy(false)
    if (error) toast(/Could not find/.test(error.message) ? 'Chạy lại supabase/donations.sql trước' : error.message, 'err')
    else { toast('Đã thêm vào sao kê', 'ok'); onDone() }
  }
  return (
    <div className="space-y-3">
      <Choice value={anon ? 'anon' : 'pub'} onChange={(v) => setAnon(v === 'anon')} options={[{ v: 'pub', label: 'Công khai tên' }, { v: 'anon', label: 'Ẩn danh' }]} />
      <Field label={anon ? 'Mật danh (tuỳ chọn, trống = Ẩn danh)' : 'Tên hiển thị'}>
        <input className="field" maxLength={anon ? 30 : 60} value={name} onChange={(e) => setName(e.target.value)} placeholder={anon ? 'Ẩn danh' : 'Cô Lan, Thầy Minh…'} />
      </Field>
      <Field label="Số tiền"><Money value={amount} onChange={setAmount} /></Field>
      {goals.length > 0 && (
        <Field label="Góp cho">
          <Choice value={goal} onChange={setGoal} options={[...goals.map((g) => ({ v: g.id, label: g.label })), { v: '', label: 'Góp chung' }]} />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Ngày nhận"><input type="date" className="field" value={at} max={today()} onChange={(e) => setAt(e.target.value)} /></Field>
        <Field label="Nhận qua (chỉ Admin thấy)"><input className="field" maxLength={60} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Momo, tiền mặt…" /></Field>
      </div>
      <p className="text-[12px] text-muted">Chỉ ghi tên thật khi người đó đồng ý hiện công khai.</p>
      <button className="btn btn-primary w-full" disabled={!ok || busy} onClick={save}><Plus className="h-4 w-4" /> Thêm vào sao kê</button>
    </div>
  )
}
