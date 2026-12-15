import { useEffect, useState } from 'react'
import type { Family, Slot, SlotMember } from '@/data/types'
import { getDB, newId, useDB } from '@/data/store'
import { quickDone, saveSlot } from '@/data/actions'
import { WD_LONG, addMinutes, fmtDur, today } from '@/lib/date'
import { Choice, Field, MoneyInput, Sheet, useConfirm, useToast } from '@/components/ui'

const ORDER = [1, 2, 3, 4, 5, 6, 0]
const dayLabel = (d: number) => WD_LONG[d].replace('Thứ ', 'T').replace('Chủ nhật', 'CN')
/** Lịch hay gặp: chạm 1 lần chọn cả bộ */
const PRESETS: { label: string; days: number[] }[] = [
  { label: '2-4-6', days: [1, 3, 5] }, { label: '3-5-7', days: [2, 4, 6] }, { label: 'T7 + CN', days: [6, 0] }, { label: 'T2 → T6', days: [1, 2, 3, 4, 5] },
]

/** Thêm / sửa khung lịch cố định. 1 khung có thể gồm nhiều bé (học chung) */
export function SlotSheet({ fam, slot, opened, onClose }: { fam: Family; slot?: Slot; opened: boolean; onClose: () => void }) {
  const db = useDB()
  const toast = useToast()
  const confirm = useConfirm()
  const kids = db.students.filter((s) => s.familyId === fam.id && s.status === 'active')
  const init = (): Slot => slot ? structuredClone(slot) : {
    // nhà chưa có buổi nào: mặc định tính từ ngày 1 tháng này (thường bắt đầu dùng app khi đã dạy được vài buổi)
    id: newId(), familyId: fam.id, weekday: 1, start: '18:00', minutes: 90,
    from: db.sessions.some((x) => x.familyId === fam.id) ? today() : today().slice(0, 8) + '01',
    members: kids.length === 1 ? [{ studentId: kids[0].id, fee: kids[0].fee }] : [],
  }
  const [s, setS] = useState<Slot>(init)
  // thêm mới: chọn được nhiều thứ cùng giờ (mỗi thứ thành 1 khung); sửa: 1 khung = 1 thứ
  const [days, setDays] = useState<number[]>([])
  useEffect(() => { if (opened) { setS(init()); setDays([]) } }, [opened]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggleDay = (d: number) => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((d) => b.includes(d))
  const set = (p: Partial<Slot>) => setS((x) => ({ ...x, ...p }))
  const mem = (id: string) => s.members.find((m) => m.studentId === id)
  const toggle = (id: string) => {
    const k = kids.find((x) => x.id === id)!
    set({ members: mem(id) ? s.members.filter((m) => m.studentId !== id) : [...s.members, { studentId: id, fee: fam.billing === 'monthly' ? 0 : k.fee }] })
  }
  const setFee = (id: string, fee: number) => set({ members: s.members.map((m): SlotMember => (m.studentId === id ? { ...m, fee } : m)) })

  const save = () => {
    const list = slot ? [s.weekday] : [...days].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
    if (!list.length) return toast('Chọn ít nhất 1 thứ trong tuần', 'err')
    if (!s.members.length) return toast('Chọn bé học trong khung giờ này', 'err')
    const clash = db.slots.find((x) => x.id !== s.id && !x.until && list.includes(x.weekday) &&
      x.start < addMinutes(s.start, s.minutes) && s.start < addMinutes(x.start, x.minutes))
    const clashName = clash && db.families.find((f) => f.id === clash.familyId)?.name
    // trùng đúng giờ bắt đầu + thời lượng = học chung lớp (hiện chung 1 ô trên lịch); lệch giờ mà chồng nhau mới là trùng lịch
    if (clash && clash.start === s.start && clash.minutes === s.minutes) toast(`Học chung giờ với ${clashName}: trên lịch sẽ hiện chung 1 lớp`, 'ok')
    else if (clash) toast(`Lưu ý: trùng giờ với ${clashName} (${dayLabel(clash.weekday)} ${clash.start})`, 'err')
    const clean: Slot = { ...s, subject: s.subject?.trim() || undefined }
    const past = slot ? saveSlot(clean) : list.flatMap((d) => saveSlot({ ...clean, id: newId(), weekday: d, members: s.members.map((m) => ({ ...m })) }))
    toast(slot ? 'Đã đổi lịch, các buổi sắp tới đã cập nhật' : `Đã thêm lịch ${list.map(dayLabel).join(', ')} lúc ${s.start}`)
    onClose()
    // bắt đầu từ ngày đã qua: hỏi chốt nhanh các buổi đã qua thay vì bắt chốt từng buổi
    if (past.length > 1) {
      const dates = getDB().sessions.filter((x) => past.includes(x.id)).map((x) => x.date).sort()
      const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
      confirm({
        title: `Có ${past.length} buổi đã qua chưa chốt`,
        text: `Từ ${dm(dates[0])} đến ${dm(dates[dates.length - 1])}. Đánh dấu tất cả là đã dạy? Buổi nào bé nghỉ thì sửa riêng sau.`,
        ok: 'Đã dạy hết', cancel: 'Để tôi chốt từng buổi',
      }).then((ok) => { if (ok) { quickDone(past); toast(`Đã chốt ${past.length} buổi`, 'ok') } })
    }
  }

  return (
    <Sheet opened={opened} onClose={onClose} title={slot ? 'Sửa lịch cố định' : 'Thêm lịch cố định'}>
      <div className="space-y-4">
        {slot ? (
          <Field label="Thứ">
            <Choice value={s.weekday} onChange={(v) => set({ weekday: v })} options={ORDER.map((d) => ({ v: d, label: dayLabel(d) }))} />
          </Field>
        ) : (
          <Field label="Thứ (chọn được nhiều ngày cùng giờ)">
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                {ORDER.map((d) => {
                  const on = days.includes(d)
                  return <button key={d} type="button" aria-pressed={on} onClick={() => toggleDay(d)} className={'chip min-w-12 ' + (on ? 'chip-on' : '')}>{dayLabel(d)}</button>
                })}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span className="text-muted">Chọn nhanh:</span>
                {PRESETS.map((p) => (
                  <button key={p.label} type="button" onClick={() => setDays(same(days, p.days) ? [] : p.days)}
                    className={'rounded-full px-2.5 py-1 font-semibold ' + (same(days, p.days) ? 'bg-primary text-white' : 'bg-primary/10 text-primary')}>{p.label}</button>
                ))}
              </div>
            </div>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Giờ bắt đầu"><input type="time" className="field" value={s.start} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label="Bắt đầu dạy từ"><input type="date" className="field" value={s.from} onChange={(e) => set({ from: e.target.value })} /></Field>
        </div>
        <Field label="Môn (không bắt buộc)" hint="1 bé học nhiều môn: mỗi môn thêm 1 lịch riêng, giá riêng">
          <input className="field" value={s.subject || ''} onChange={(e) => set({ subject: e.target.value || undefined })} placeholder={kids.find((k) => mem(k.id))?.subject || 'VD: Toán'} />
        </Field>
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
        <button className="btn btn-primary w-full" onClick={save}>{!slot && days.length > 1 ? `Lưu lịch ${days.length} buổi/tuần` : 'Lưu lịch'}</button>
      </div>
    </Sheet>
  )
}
