import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, LoaderCircle, MapPin, Plus, X } from 'lucide-react'
import type { Family, Student } from '@/data/types'
import { getDB, newId } from '@/data/store'
import { addPayment, autoFamilyName, newFamily, newStudent, quickDone, saveFamily, saveSlot } from '@/data/actions'
import { getPosition } from '@/lib/geo'
import { WD_LONG, fmtDur, today } from '@/lib/date'
import { fmt } from '@/lib/money'
import { Choice, Field, MoneyInput, Screen, Section, Switch, useConfirm, useToast } from '@/components/ui'

const ORDER = [1, 2, 3, 4, 5, 6, 0]
const dayLabel = (d: number) => WD_LONG[d].replace('Thứ ', 'T').replace('Chủ nhật', 'CN')
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** 1 dòng lịch khi thêm học sinh: 1 môn, các thứ học cùng giờ. fee: giá riêng môn này (chỉ khi 1 bé học nhiều môn) */
interface Plan { id: string; subject: string; days: number[]; start: string; minutes: number; fee?: number }
const newPlan = (): Plan => ({ id: newId(), subject: '', days: [], start: '18:00', minutes: 90 })

/**
 * Thêm / sửa học sinh. Thêm mới: 1 màn gồm tên bé, học phí, lịch (1 hoặc nhiều môn), ngày bắt đầu,
 * phụ huynh (không bắt buộc), chuyển từ sổ cũ. Tên hiển thị tự ghép từ tên các bé, trừ khi đặt tên gọi riêng.
 */
export default function FamilyForm() {
  const { fid } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const db = getDB()
  const existing = db.families.find((f) => f.id === fid)
  const isNew = !existing
  const [fam, setFam] = useState<Family>(() => existing ? structuredClone(existing) : newFamily())
  const [kids, setKids] = useState<Student[]>(() => existing
    ? structuredClone(db.students.filter((s) => s.familyId === existing.id))
    : [newStudent(fam.id)])
  const [customName, setCustomName] = useState(existing && !existing.autoName ? existing.name : '')
  const [plans, setPlans] = useState<Plan[]>([newPlan()])
  const monthStart = today().slice(0, 8) + '01'
  const [from, setFrom] = useState(monthStart)
  // chuyển từ sổ cũ
  const [owe, setOwe] = useState<'none' | 'debt' | 'credit'>('none')
  const [oweAmt, setOweAmt] = useState(0)
  const [makeup, setMakeup] = useState(0)
  const [paidNow, setPaidNow] = useState(0)
  const [locating, setLocating] = useState(false)

  const set = (p: Partial<Family>) => setFam((f) => ({ ...f, ...p }))
  const setPol = (p: Partial<Family['policy']>) => setFam((f) => ({ ...f, policy: { ...f.policy, ...p } }))
  const setKid = (i: number, p: Partial<Student>) => setKids((k) => k.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const setPlan = (i: number, p: Partial<Plan>) => setPlans((x) => x.map((y, j) => (j === i ? { ...y, ...p } : y)))
  const monthly = fam.billing === 'monthly'
  const oneKid = kids.length === 1
  // 1 bé học nhiều môn, giá khác nhau: mỗi môn nhập giá riêng
  const planFees = isNew && oneKid && plans.length > 1 && !monthly
  const preview = customName.trim() || autoFamilyName(db, fam.id, kids.filter((k) => k.name.trim()))

  const pin = async () => {
    setLocating(true)
    try {
      const p = await getPosition()
      set({ lat: p.coords.latitude, lng: p.coords.longitude })
      toast(`Đã lưu vị trí (sai số ~${Math.round(p.coords.accuracy)}m)`)
    } catch (e) { toast((e as Error).message, 'err') } finally { setLocating(false) }
  }

  const save = () => {
    const list = kids.filter((k) => k.name.trim()).map((k) => ({ ...k, name: k.name.trim() }))
    if (!list.length) return toast('Nhập tên học sinh', 'err')
    if (monthly && !fam.monthlyFee) return toast('Nhập học phí mỗi tháng', 'err')
    if (planFees) {
      if (plans.some((p) => p.days.length && !(p.fee ?? list[0].fee))) return toast('Nhập học phí/buổi cho từng môn', 'err')
      if (!list[0].fee) list[0].fee = plans.find((p) => p.days.length && p.fee)?.fee || 0
    } else if (!monthly && list.some((k) => !k.fee)) return toast(oneKid ? 'Nhập học phí/buổi' : 'Nhập học phí/buổi cho từng bé', 'err')

    const name = customName.trim()
    const f: Family = { ...fam, name, autoName: !name }
    if (isNew) {
      if (owe !== 'none' && oweAmt) f.carry = owe === 'debt' ? oweAmt : -oweAmt
      if (makeup) f.makeupCarry = makeup
    }
    saveFamily(f, list)

    // lịch cố định: mỗi môn × mỗi thứ = 1 khung
    let past: string[] = []
    if (isNew) {
      const active = list.filter((k) => k.status === 'active')
      for (const p of plans) {
        for (const d of [...p.days].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))) {
          past = past.concat(saveSlot({
            id: newId(), familyId: f.id, weekday: d, start: p.start, minutes: p.minutes, from,
            subject: p.subject.trim() || undefined,
            members: active.map((k) => ({ studentId: k.id, fee: monthly ? 0 : planFees ? p.fee ?? k.fee : k.fee })),
          }))
        }
      }
      if (paidNow > 0) addPayment({ familyId: f.id, amount: paidNow, date: today(), method: 'bank', note: 'Chuyển từ sổ cũ' })
    }
    const hasPlan = plans.some((p) => p.days.length)
    toast(existing ? 'Đã lưu' : hasPlan ? 'Đã thêm học sinh và lịch học' : 'Đã thêm. Giờ đặt lịch học nhé')
    nav('/family/' + f.id, { replace: true })
    // buổi đã qua từ ngày bắt đầu: hỏi chốt 1 lần
    if (past.length) {
      const dates = getDB().sessions.filter((x) => past.includes(x.id)).map((x) => x.date).sort()
      confirm({
        title: `Từ ${dm(dates[0])} đã dạy ${past.length} buổi?`,
        text: `Có ${past.length} buổi theo lịch từ ${dm(dates[0])} đến ${dm(dates[dates.length - 1])}. Đánh dấu tất cả là đã dạy? Buổi nào nghỉ thì sửa riêng sau.`,
        ok: 'Đã dạy hết', cancel: 'Để tôi chốt từng buổi',
      }).then((ok) => { if (ok) { quickDone(past); toast(`Đã chốt ${past.length} buổi`, 'ok') } })
    }
  }

  return (
    <Screen title={existing ? 'Sửa thông tin' : 'Thêm học sinh'} back>
      <Section title={oneKid ? 'Học sinh' : `Học sinh (${kids.length} bé học cùng)`}>
        <div className="space-y-2">
          {kids.map((k, i) => (
            <div key={k.id} className="card space-y-3">
              <div className="flex items-center gap-2">
                <input className="field font-semibold" aria-label={oneKid ? 'Tên học sinh' : `Tên bé ${i + 1}`} value={k.name}
                  onChange={(e) => setKid(i, { name: e.target.value })} placeholder={oneKid ? 'Tên học sinh, VD: Minh' : `Tên bé ${i + 1}`} />
                {kids.length > 1 && !db.sessions.some((s) => s.attendees.some((a) => a.studentId === k.id)) &&
                  <button aria-label="Bỏ bé này" className="rounded-full p-2 opacity-50" onClick={() => setKids(kids.filter((_, j) => j !== i))}><X className="h-5 w-5" /></button>}
              </div>
              {!monthly && !planFees && <MoneyInput label={oneKid ? 'Học phí mỗi buổi' : `Học phí/buổi của ${k.name || 'bé'}`} value={k.fee} onChange={(n) => setKid(i, { fee: n })} placeholder="150k" quick={[150000, 200000, 250000, 300000, 400000]} />}
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-1 text-[13px] text-muted">
                  {[k.grade, k.subject, k.book].filter(Boolean).join(' · ') || 'Lớp, môn, bộ sách (không bắt buộc)'}
                  <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                </summary>
                <div className="mt-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input className="field" aria-label="Lớp" value={k.grade || ''} onChange={(e) => setKid(i, { grade: e.target.value })} placeholder="Lớp 7" />
                    <input className="field" aria-label="Môn" value={k.subject || ''} onChange={(e) => setKid(i, { subject: e.target.value })} placeholder="Môn" />
                  </div>
                  <input className="field" aria-label="Bộ sách" value={k.book || ''} onChange={(e) => setKid(i, { book: e.target.value })} placeholder="Bộ sách (Kết nối tri thức…)" />
                </div>
              </details>
              {existing && <Choice value={k.status} onChange={(v) => setKid(i, { status: v })}
                options={[{ v: 'active', label: 'Đang học' }, { v: 'paused', label: 'Tạm nghỉ' }, { v: 'stopped', label: 'Đã dừng' }]} />}
            </div>
          ))}
          <button type="button" className="flex items-center gap-1 px-1 text-[14px] font-semibold text-primary" onClick={() => setKids([...kids, newStudent(fam.id)])}>
            <Plus className="h-4 w-4" /> Em/anh học cùng (chung lịch, chung phiếu học phí)
          </button>
        </div>
      </Section>

      <Section title="Học phí">
        <div className="card space-y-3">
          <Choice value={monthly ? 'month' : 'session'} onChange={(v) => set({ billing: v === 'month' ? 'monthly' : fam.billing === 'monthly' ? 'advance' : fam.billing })}
            options={[{ v: 'session', label: 'Tính theo buổi' }, { v: 'month', label: 'Cố định mỗi tháng' }]} />
          {monthly
            ? <MoneyInput label={oneKid ? 'Học phí mỗi tháng' : 'Học phí cả nhà mỗi tháng'} value={fam.monthlyFee} onChange={(n) => set({ monthlyFee: n })} placeholder="1,6tr" quick={[1200000, 1600000, 2000000, 2800000]} />
            : <p className="text-[13px] text-muted">{fam.billing === 'advance' ? 'Đầu tháng thu đủ các buổi theo lịch, buổi nghỉ trừ vào tháng sau.' : fam.billing === 'per_session' ? 'Dạy bao nhiêu buổi tính bấy nhiêu, thu cuối kỳ.' : `Đóng trước gói ${fam.packageSize || 8} buổi.`} Đổi cách thu ở "Tuỳ chọn khác".</p>}
        </div>
      </Section>

      {isNew ? (
        <Section title="Lịch học">
          <div className="space-y-2">
            {plans.map((p, i) => (
              <div key={p.id} className="card space-y-3" data-testid="plan">
                <div className="flex items-center gap-2">
                  <input className="field" aria-label={`Môn ${i + 1}`} value={p.subject} onChange={(e) => setPlan(i, { subject: e.target.value })}
                    placeholder={plans.length > 1 ? `Môn ${i + 1}, VD: Toán` : 'Môn (không bắt buộc)'} />
                  {plans.length > 1 && <button aria-label="Bỏ môn này" className="rounded-full p-2 opacity-50" onClick={() => setPlans(plans.filter((_, j) => j !== i))}><X className="h-5 w-5" /></button>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {ORDER.map((d) => {
                    const on = p.days.includes(d)
                    return <button key={d} type="button" aria-pressed={on} onClick={() => setPlan(i, { days: on ? p.days.filter((x) => x !== d) : [...p.days, d] })}
                      className={'chip min-w-12 ' + (on ? 'chip-on' : '')}>{dayLabel(d)}</button>
                  })}
                </div>
                <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                  <Field label="Giờ"><input type="time" className="field" aria-label={`Giờ môn ${i + 1}`} value={p.start} onChange={(e) => setPlan(i, { start: e.target.value })} /></Field>
                  <Choice value={p.minutes} onChange={(v) => setPlan(i, { minutes: v })} options={[60, 90, 120].map((d) => ({ v: d, label: fmtDur(d) }))} />
                </div>
                {planFees && <MoneyInput label={`Học phí/buổi${p.subject.trim() ? ' môn ' + p.subject.trim() : ''}`} value={p.fee ?? kids[0].fee} onChange={(n) => setPlan(i, { fee: n })} placeholder="150k" quick={[150000, 200000, 250000, 300000, 400000]} />}
              </div>
            ))}
            <button type="button" className="flex items-center gap-1 px-1 text-[14px] font-semibold text-primary" onClick={() => setPlans([...plans, newPlan()])}>
              <Plus className="h-4 w-4" /> Thêm môn khác
            </button>
            <div className="card space-y-2">
              <Field label="Bắt đầu dạy từ" hint={from < today() ? 'Các buổi đã qua sẽ được tạo lại, app hỏi chốt 1 lần.' : undefined}>
                <div className="space-y-2">
                  <Choice value={from === monthStart ? 'm' : from === today() ? 't' : 'x'} onChange={(v) => v !== 'x' && setFrom(v === 'm' ? monthStart : today())}
                    options={[{ v: 'm', label: `Đầu tháng (${dm(monthStart)})` }, { v: 't', label: 'Hôm nay' }, { v: 'x', label: 'Ngày khác' }]} />
                  <input type="date" className="field" aria-label="Ngày bắt đầu" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
                </div>
              </Field>
            </div>
            <p className="px-1 text-[12px] text-muted">Chưa có lịch cố định thì bỏ trống, thêm sau trong trang học sinh.</p>
          </div>
        </Section>
      ) : <p className="px-1 text-[13px] text-muted">Đổi lịch học, thêm môn: vào trang học sinh, mục Lịch cố định.</p>}

      <Section title="Phụ huynh (không bắt buộc)">
        <div className="card space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Xưng hô"><input className="field" value={fam.parentName || ''} onChange={(e) => set({ parentName: e.target.value })} placeholder="chị Lan" /></Field>
            <Field label="SĐT / Zalo"><input className="field" inputMode="tel" value={fam.phone || ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
          </div>
          <Field label="Địa chỉ"><input className="field" value={fam.address || ''} onChange={(e) => set({ address: e.target.value })} /></Field>
          <button type="button" className="btn btn-soft w-full" onClick={pin} disabled={locating}>
            {locating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
            {fam.lat != null ? 'Cập nhật vị trí nhà (đang đứng tại nhà)' : 'Lưu vị trí hiện tại làm nhà học sinh'}
          </button>
          {fam.lat != null && <p className="text-center text-[12px] text-muted">Đã lưu: {fam.lat.toFixed(5)}, {fam.lng!.toFixed(5)} · <button className="underline" onClick={() => set({ lat: undefined, lng: undefined })}>xoá</button></p>}
        </div>
      </Section>

      {isNew && (
        <details className="card group" data-testid="carry">
          <summary className="flex cursor-pointer list-none items-center gap-2">
            <span className="flex-1"><span className="block font-semibold">Chuyển từ sổ cũ</span>
              <span className="block text-[13px] text-muted">Đã dạy trước khi dùng app: còn nợ, đóng dư, nợ dạy bù</span></span>
            <ChevronDown className="h-5 w-5 text-muted transition group-open:rotate-180" />
          </summary>
          <div className="mt-4 space-y-4">
            <Field label="Tính tới trước tháng này, phụ huynh">
              <Choice value={owe} onChange={setOwe} options={[{ v: 'none', label: 'Đã xong' }, { v: 'debt', label: 'Còn nợ' }, { v: 'credit', label: 'Đóng dư' }]} />
            </Field>
            {owe !== 'none' && <MoneyInput label={owe === 'debt' ? 'Còn nợ bao nhiêu' : 'Đóng dư bao nhiêu'} value={oweAmt} onChange={setOweAmt} />}
            <Field label="Bạn còn nợ dạy bù">
              <Choice value={makeup} onChange={setMakeup} options={[0, 1, 2, 3, 4].map((n) => ({ v: n, label: n ? `${n} buổi` : 'Không' }))} />
            </Field>
            <MoneyInput label="Tháng này đã thu được" value={paidNow} onChange={setPaidNow} placeholder="0" />
          </div>
        </details>
      )}

      <details className="card group">
        <summary className="flex cursor-pointer list-none items-center gap-2">
          <span className="flex-1"><span className="block font-semibold">Tuỳ chọn khác</span>
            <span className="block text-[13px] text-muted">Tên gọi riêng, cách thu, thoả thuận khi nghỉ, ghi chú</span></span>
          <ChevronDown className="h-5 w-5 text-muted transition group-open:rotate-180" />
        </summary>
        <div className="mt-4 space-y-4">
          <Field label="Tên gọi riêng" hint={`Bỏ trống: app tự gọi là "${preview}"`}>
            <input className="field" aria-label="Tên gọi riêng" value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="VD: Nhà chị Lan" />
          </Field>
          {!monthly && (
            <Field label="Cách thu học phí">
              <div className="grid gap-2">
                {([
                  ['advance', 'Thu trước đầu tháng', 'Đầu tháng thu đủ buổi theo lịch, tháng sau trừ buổi nghỉ'],
                  ['per_session', 'Thu cuối kỳ', 'Dạy bao nhiêu buổi tính bấy nhiêu'],
                  ['package', 'Đóng trước theo gói', 'VD đóng 8 buổi, hết gói app nhắc thu tiếp'],
                ] as const).map(([v, a, b]) => (
                  <button key={v} type="button" aria-pressed={fam.billing === v} onClick={() => set({ billing: v })}
                    className={'flex items-center gap-3 rounded-2xl p-3 text-left ring-1 transition ' + (fam.billing === v ? 'bg-primary/[.07] ring-2 ring-primary' : 'ring-black/10 dark:ring-white/15')}>
                    <span className={'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ' + (fam.billing === v ? 'border-primary bg-primary' : 'border-black/20 dark:border-white/30')}>
                      {fam.billing === v && <span className="h-2 w-2 rounded-full bg-white" />}
                    </span>
                    <span><span className="block text-[15px] font-semibold">{a}</span><span className="block text-[13px] text-muted">{b}</span></span>
                  </button>
                ))}
              </div>
            </Field>
          )}
          {fam.billing === 'package' && (
            <Field label="Mỗi gói bao nhiêu buổi" hint={kids[0]?.fee ? `1 gói ≈ ${fmt((fam.packageSize || 8) * kids.filter((k) => k.status === 'active').reduce((t, k) => t + k.fee, 0))} (theo giá/buổi các bé)` : undefined}>
              <PackageSizeInput value={fam.packageSize || 8} onChange={(n) => set({ packageSize: n })} />
            </Field>
          )}
          {fam.billing === 'advance' && (
            <Field label="Hạn thu tiền đầu tháng" hint="Từ ngày 1 app nhắc gửi phiếu, quá hạn này thì nhắc gấp">
              <Choice value={fam.billDay || 5} onChange={(v) => set({ billDay: v })} options={[3, 5, 7, 10].map((v) => ({ v, label: `Ngày ${v}` }))} />
            </Field>
          )}
          {(fam.billing === 'per_session' || monthly) && (
            <Field label="Ngày chốt học phí hằng tháng" hint="Tới ngày này app nhắc bạn gửi phiếu học phí">
              <Choice value={fam.billDay || 0} onChange={(v) => set({ billDay: v || undefined })} options={[[0, 'Cuối tháng'], [1, 'Ngày 1'], [5, 'Ngày 5'], [10, 'Ngày 10'], [15, 'Ngày 15']].map(([v, l]) => ({ v: v as number, label: l }))} />
            </Field>
          )}
          <div className="space-y-4 rounded-2xl p-3 ring-1 ring-black/10 dark:ring-white/15">
            <p className="font-semibold">Thoả thuận khi nghỉ học</p>
            <Field label="Phụ huynh báo trước ít nhất bao lâu thì không tính tiền">
              <Choice value={fam.policy.noticeHours} onChange={(v) => setPol({ noticeHours: v })} options={[2, 6, 12, 24].map((h) => ({ v: h, label: `${h} tiếng` }))} />
            </Field>
            <Field label="Nghỉ đột xuất / báo muộn thì thu">
              <Choice value={fam.policy.lateChargePct} onChange={(v) => setPol({ lateChargePct: v })} options={[0, 50, 100].map((p) => ({ v: p, label: p ? `${p}% học phí` : 'Không thu' }))} />
            </Field>
            <Switch on={fam.policy.makeupOnNotice} onChange={(v) => setPol({ makeupOnNotice: v })} label="Báo trước thì được dạy bù" />
          </div>
          <Field label="Ghi chú"><textarea className="field" rows={2} value={fam.note || ''} onChange={(e) => set({ note: e.target.value })} /></Field>
        </div>
      </details>

      <button className="btn btn-primary w-full !py-3.5" onClick={save}>{existing ? 'Lưu' : 'Lưu học sinh'}</button>
    </Screen>
  )
}

/** Số buổi mỗi gói: tự nhập (1–60), các nút bên dưới chỉ là gợi ý nhanh */
function PackageSizeInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => { if (Number(text) !== value) setText(String(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (n: number) => { setText(String(n)); onChange(n) }
  return (
    <div>
      <span className="relative block">
        <input inputMode="numeric" aria-label="Số buổi mỗi gói" className="field pr-14 tabular" value={text} placeholder="8"
          onChange={(e) => {
            const t = e.target.value.replace(/\D/g, '').slice(0, 2)
            setText(t)
            const n = Number(t)
            if (n >= 1 && n <= 60) onChange(n)
          }}
          onBlur={() => setText(String(value))} />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted">buổi</span>
      </span>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[4, 8, 10, 12, 16, 20].map((n) => (
          <button key={n} type="button" onClick={() => pick(n)} aria-pressed={n === value}
            className={'rounded-full px-2.5 py-1 text-[13px] font-medium tabular ' + (n === value ? 'bg-primary text-white' : 'bg-black/[.05] dark:bg-white/10')}>{n} buổi</button>
        ))}
      </div>
    </div>
  )
}
