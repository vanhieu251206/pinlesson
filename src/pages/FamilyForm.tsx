import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, LoaderCircle, MapPin, Plus, X } from 'lucide-react'
import type { Family, Student } from '@/data/types'
import { getDB } from '@/data/store'
import { newFamily, newStudent, saveFamily } from '@/data/actions'
import { getPosition } from '@/lib/geo'
import { fmt } from '@/lib/money'
import { Choice, Field, MoneyInput, Screen, Section, Switch, useToast } from '@/components/ui'

/** Thêm / sửa 1 nhà: phụ huynh, các bé, cách tính tiền, chính sách nghỉ, vị trí nhà */
export default function FamilyForm() {
  const { fid } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const db = getDB()
  const existing = db.families.find((f) => f.id === fid)
  const [fam, setFam] = useState<Family>(() => existing ? structuredClone(existing) : newFamily())
  const [kids, setKids] = useState<Student[]>(() => existing
    ? structuredClone(db.students.filter((s) => s.familyId === existing.id))
    : [newStudent(fam.id)])
  const [locating, setLocating] = useState(false)
  const set = (p: Partial<Family>) => setFam((f) => ({ ...f, ...p }))
  const setPol = (p: Partial<Family['policy']>) => setFam((f) => ({ ...f, policy: { ...f.policy, ...p } }))
  const setKid = (i: number, p: Partial<Student>) => setKids((k) => k.map((x, j) => (j === i ? { ...x, ...p } : x)))

  const pin = async () => {
    setLocating(true)
    try {
      const p = await getPosition()
      set({ lat: p.coords.latitude, lng: p.coords.longitude })
      toast(`Đã lưu vị trí (sai số ~${Math.round(p.coords.accuracy)}m)`)
    } catch (e) { toast((e as Error).message, 'err') } finally { setLocating(false) }
  }

  const save = () => {
    const list = kids.filter((k) => k.name.trim())
    if (!list.length) return toast('Nhập tên ít nhất 1 bé', 'err')
    const name = fam.name.trim() || (fam.parentName?.trim() ? 'Nhà ' + fam.parentName.trim() : 'Nhà bé ' + list[0].name.trim())
    if (fam.billing === 'monthly' && !fam.monthlyFee) return toast('Nhập học phí trọn tháng', 'err')
    if (fam.billing !== 'monthly' && list.some((k) => !k.fee)) return toast('Nhập học phí/buổi cho từng bé', 'err')
    saveFamily({ ...fam, name }, list.map((k) => ({ ...k, name: k.name.trim() })))
    toast(existing ? 'Đã lưu' : 'Đã thêm. Giờ đặt lịch dạy cố định nhé')
    nav('/family/' + fam.id, { replace: true })
  }

  return (
    <Screen title={existing ? 'Sửa thông tin' : 'Thêm nhà học sinh'} back>
      <Section title="Phụ huynh">
        <div className="card space-y-3">
          <Field label="Tên hiển thị"><input className="field" value={fam.name} onChange={(e) => set({ name: e.target.value })} placeholder="VD: Nhà chị Lan (bỏ trống tự đặt)" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Xưng hô phụ huynh"><input className="field" value={fam.parentName || ''} onChange={(e) => set({ parentName: e.target.value })} placeholder="chị Lan" /></Field>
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

      <Section title={`Các bé (${kids.length})`} right={<button className="flex items-center gap-1 text-[14px] font-semibold text-primary" onClick={() => setKids([...kids, newStudent(fam.id)])}><Plus className="h-4 w-4" /> Thêm bé</button>}>
        <div className="space-y-2">
          {kids.map((k, i) => (
            <div key={k.id} className="card space-y-3">
              <div className="flex items-center gap-2">
                <input className="field font-semibold" aria-label={`Tên bé ${i + 1}`} value={k.name} onChange={(e) => setKid(i, { name: e.target.value })} placeholder={`Tên bé ${i + 1}`} />
                {kids.length > 1 && !db.sessions.some((s) => s.attendees.some((a) => a.studentId === k.id)) &&
                  <button aria-label="Bỏ bé này" className="rounded-full p-2 opacity-50" onClick={() => setKids(kids.filter((_, j) => j !== i))}><X className="h-5 w-5" /></button>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input className="field" aria-label="Lớp" value={k.grade || ''} onChange={(e) => setKid(i, { grade: e.target.value })} placeholder="Lớp 7" />
                <input className="field" aria-label="Môn" value={k.subject || ''} onChange={(e) => setKid(i, { subject: e.target.value })} placeholder="Môn" />
              </div>
              <input className="field" aria-label="Bộ sách" value={k.book || ''} onChange={(e) => setKid(i, { book: e.target.value })} placeholder="Bộ sách (Kết nối tri thức…)" />
              {fam.billing !== 'monthly' && <MoneyInput label={`Học phí/buổi của ${k.name || 'bé'}`} value={k.fee} onChange={(n) => setKid(i, { fee: n })} placeholder="150k" quick={[120000, 150000, 180000, 200000, 250000]} />}
              {existing && <Choice value={k.status} onChange={(v) => setKid(i, { status: v })}
                options={[{ v: 'active', label: 'Đang học' }, { v: 'paused', label: 'Tạm nghỉ' }, { v: 'stopped', label: 'Đã dừng' }]} />}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Cách thu học phí">
        <div className="card space-y-3">
          <div className="grid gap-2">
            {([
              ['advance', 'Thu trước đầu tháng', 'Đầu tháng thu đủ buổi theo lịch, tháng sau trừ buổi nghỉ'],
              ['per_session', 'Theo buổi, thu cuối kỳ', 'Dạy bao nhiêu buổi tính bấy nhiêu'],
              ['package', 'Đóng trước theo gói', 'VD đóng 8 buổi, hết gói app nhắc thu tiếp'],
              ['monthly', 'Trọn tháng', 'Giá cố định mỗi tháng'],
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
          {fam.billing === 'monthly' && <MoneyInput label="Học phí cả nhà mỗi tháng" value={fam.monthlyFee} onChange={(n) => set({ monthlyFee: n })} placeholder="1,6tr" quick={[1200000, 1600000, 2000000, 2400000]} />}
          {fam.billing === 'package' && (
            <Field label="Mỗi gói bao nhiêu buổi" hint={kids[0]?.fee ? `1 gói ≈ ${fmt((fam.packageSize || 8) * kids.filter((k) => k.status === 'active').reduce((t, k) => t + k.fee, 0))} (theo giá/buổi các bé)` : undefined}>
              <PackageSizeInput value={fam.packageSize || 8} onChange={(n) => set({ packageSize: n })} />
            </Field>
          )}
          {fam.billing !== 'package' && (
            fam.billing === 'advance' ? (
              <Field label="Hạn thu tiền đầu tháng" hint="Từ ngày 1 app nhắc gửi phiếu, quá hạn này thì nhắc gấp">
                <Choice value={fam.billDay || 5} onChange={(v) => set({ billDay: v })} options={[3, 5, 7, 10].map((v) => ({ v, label: `Ngày ${v}` }))} />
              </Field>
            ) : (
            <Field label="Ngày chốt học phí hằng tháng" hint="Tới ngày này app nhắc bạn gửi phiếu học phí">
              <Choice value={fam.billDay || 0} onChange={(v) => set({ billDay: v || undefined })} options={[[0, 'Cuối tháng'], [1, 'Ngày 1'], [5, 'Ngày 5'], [10, 'Ngày 10'], [15, 'Ngày 15']].map(([v, l]) => ({ v: v as number, label: l }))} />
            </Field>
            )
          )}
        </div>
      </Section>

      <details className="card group">
        <summary className="flex cursor-pointer list-none items-center gap-2">
          <span className="flex-1"><span className="block font-semibold">Thỏa thuận khi nghỉ học</span>
            <span className="block text-[13px] text-muted">Báo trước {fam.policy.noticeHours}h · đột xuất thu {fam.policy.lateChargePct}% · {fam.policy.makeupOnNotice ? 'có dạy bù' : 'không bù'}</span></span>
          <ChevronDown className="h-5 w-5 text-muted transition group-open:rotate-180" />
        </summary>
        <div className="mt-4 space-y-4">
          <Field label="Phụ huynh báo trước ít nhất bao lâu thì không tính tiền">
            <Choice value={fam.policy.noticeHours} onChange={(v) => setPol({ noticeHours: v })} options={[2, 6, 12, 24].map((h) => ({ v: h, label: `${h} tiếng` }))} />
          </Field>
          <Field label="Nghỉ đột xuất / báo muộn thì thu">
            <Choice value={fam.policy.lateChargePct} onChange={(v) => setPol({ lateChargePct: v })} options={[0, 50, 100].map((p) => ({ v: p, label: p ? `${p}% học phí` : 'Không thu' }))} />
          </Field>
          <Switch on={fam.policy.makeupOnNotice} onChange={(v) => setPol({ makeupOnNotice: v })} label="Báo trước thì được dạy bù" />
          <p className="text-[12px] text-muted">Mẹo: nói rõ thỏa thuận này với phụ huynh ngay buổi đầu, sau này app tự tính đúng theo đó.</p>
        </div>
      </details>

      <Field label="Ghi chú"><textarea className="field" rows={2} value={fam.note || ''} onChange={(e) => set({ note: e.target.value })} /></Field>
      <button className="btn btn-primary w-full !py-3.5" onClick={save}>{existing ? 'Lưu' : 'Thêm nhà học sinh'}</button>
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
