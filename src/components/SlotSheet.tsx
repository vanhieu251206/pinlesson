import { useEffect, useState } from 'react'
import type { Family, Slot, SlotMember } from '@/data/types'
import { newId, useDB } from '@/data/store'
import { saveSlot } from '@/data/actions'
import { WD_LONG, addMinutes, fmtDur, today } from '@/lib/date'
import { Choice, Field, MoneyInput, Sheet, useToast } from '@/components/ui'

const ORDER = [1, 2, 3, 4, 5, 6, 0]

/** Thêm / sửa khung lịch cố định. 1 khung có thể gồm nhiều bé (học chung) */
export function SlotSheet({ fam, slot, opened, onClose }: { fam: Family; slot?: Slot; opened: boolean; onClose: () => void }) {
  const db = useDB()
  const toast = useToast()
  const kids = db.students.filter((s) => s.familyId === fam.id && s.status === 'active')
  const init = (): Slot => slot ? structuredClone(slot) : {
    id: newId(), familyId: fam.id, weekday: 1, start: '18:00', minutes: 90, from: today(),
    members: kids.length === 1 ? [{ studentId: kids[0].id, fee: kids[0].fee }] : [],
  }
  const [s, setS] = useState<Slot>(init)
  useEffect(() => { if (opened) setS(init()) }, [opened]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<Slot>) => setS((x) => ({ ...x, ...p }))
  const mem = (id: string) => s.members.find((m) => m.studentId === id)
  const toggle = (id: string) => {
    const k = kids.find((x) => x.id === id)!
    set({ members: mem(id) ? s.members.filter((m) => m.studentId !== id) : [...s.members, { studentId: id, fee: fam.billing === 'monthly' ? 0 : k.fee }] })
  }
  const setFee = (id: string, fee: number) => set({ members: s.members.map((m): SlotMember => (m.studentId === id ? { ...m, fee } : m)) })

  const save = () => {
    if (!s.members.length) return toast('Chọn bé học trong khung giờ này', 'err')
    const clash = db.slots.find((x) => x.id !== s.id && !x.until && x.weekday === s.weekday &&
      x.start < addMinutes(s.start, s.minutes) && s.start < addMinutes(x.start, x.minutes))
    if (clash) toast(`Lưu ý: trùng giờ với ${db.families.find((f) => f.id === clash.familyId)?.name} (${clash.start})`, 'err')
    saveSlot(s)
    toast(slot ? 'Đã đổi lịch, các buổi sắp tới đã cập nhật' : 'Đã thêm lịch cố định')
    onClose()
  }

  return (
    <Sheet opened={opened} onClose={onClose} title={slot ? 'Sửa lịch cố định' : 'Thêm lịch cố định'}>
      <div className="space-y-4">
        <Field label="Thứ">
          <Choice value={s.weekday} onChange={(v) => set({ weekday: v })} options={ORDER.map((d) => ({ v: d, label: WD_LONG[d].replace('Thứ ', 'T').replace('Chủ nhật', 'CN') }))} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Giờ bắt đầu"><input type="time" className="field" value={s.start} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label="Áp dụng từ ngày"><input type="date" className="field" value={s.from} onChange={(e) => set({ from: e.target.value })} /></Field>
        </div>
        <Field label="Thời lượng"><Choice value={s.minutes} onChange={(v) => set({ minutes: v })} options={[60, 90, 120, 150].map((d) => ({ v: d, label: fmtDur(d) }))} /></Field>
        <Field label="Bé học trong khung này">
          <div className="space-y-2">
            {kids.map((k) => {
              const m = mem(k.id)
              return (
                <div key={k.id} className={'rounded-2xl p-3 ring-1 ' + (m ? 'bg-primary/5 ring-primary/40' : 'ring-black/10 dark:ring-white/15')}>
                  <button type="button" aria-pressed={!!m} onClick={() => toggle(k.id)} className="flex w-full items-center gap-2 text-left">
                    <span className={'flex h-5 w-5 items-center justify-center rounded-md border-2 ' + (m ? 'border-primary bg-primary text-white' : 'border-black/25 dark:border-white/30')}>{m && '✓'}</span>
                    <span className="flex-1 font-semibold">{k.name}</span><span className="text-[13px] text-muted">{[k.grade, k.subject].filter(Boolean).join(' · ')}</span>
                  </button>
                  {m && fam.billing !== 'monthly' && <div className="mt-2"><MoneyInput label={`Giá/buổi của ${k.name} trong khung này`} value={m.fee} onChange={(n) => setFee(k.id, n)} /></div>}
                </div>
              )
            })}
            {!kids.length && <p className="text-[14px] text-muted">Nhà này chưa có bé nào đang học.</p>}
          </div>
        </Field>
        {kids.length > 1 && <p className="text-[13px] text-muted">
          2 bé <b>học chung</b> một buổi: chọn cả 2 ở đây (giá ưu đãi thì sửa giá từng bé; tính trọn gói thì để 1 bé giá đủ, bé kia 0đ).
          2 bé <b>học nối tiếp</b> (17h bé lớn, 18h bé nhỏ): tạo 2 khung riêng.
        </p>}
        {slot && <p className="text-[13px] text-muted">Đổi lịch / đổi giá chỉ áp cho các buổi chưa dạy. Buổi đã dạy giữ nguyên giá cũ.</p>}
        <button className="btn btn-primary w-full" onClick={save}>Lưu lịch</button>
      </div>
    </Sheet>
  )
}
