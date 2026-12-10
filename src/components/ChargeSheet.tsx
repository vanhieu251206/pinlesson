import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { Charge, Family } from '@/data/types'
import { addCharge, deleteCharge, updateCharge, withUndo } from '@/data/actions'
import { today } from '@/lib/date'
import { fmt } from '@/lib/money'
import { Field, MoneyInput, Sheet, useConfirm, useToast } from '@/components/ui'

const QUICK = ['In đề cương', 'Mua đồ dùng học tập', 'Sách, tài liệu']

/** Thêm / sửa / xoá khoản phát sinh ngoài học phí (in đề cương, mua đồ hộ…). Cộng vào phiếu tháng theo ngày. */
export function ChargeSheet({ fam, opened, onClose, edit, date: date0 }: { fam: Family; opened: boolean; onClose: () => void; edit?: Charge | null; date?: string }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState(today())
  useEffect(() => {
    if (!opened) return
    if (edit) { setLabel(edit.label); setAmount(edit.amount); setDate(edit.date) }
    else { setLabel(''); setAmount(0); setDate(date0 || today()) }
  }, [opened, edit?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    const name = label.trim()
    if (!name) return toast('Nhập tên khoản, vd: In đề cương', 'err')
    if (amount <= 0) return toast('Nhập số tiền', 'err')
    const data = { label: name, amount, date }
    const undo = withUndo(() => edit ? updateCharge(edit.id, data) : addCharge({ familyId: fam.id, ...data }))
    toast(`${edit ? 'Đã sửa' : 'Đã thêm'} ${name} ${fmt(amount)} vào phiếu tháng ${Number(date.slice(5, 7))}`, 'ok', undo)
    onClose()
  }
  const remove = async () => {
    if (!edit) return
    if (await confirm({ title: `Xoá khoản "${edit.label}"?`, text: `${fmt(edit.amount)} sẽ bị bỏ khỏi phiếu học phí.`, ok: 'Xoá', danger: true })) {
      const undo = withUndo(() => deleteCharge(edit.id)); toast('Đã xoá', 'ok', undo); onClose()
    }
  }
  return (
    <Sheet opened={opened} onClose={onClose} title={`${edit ? 'Sửa khoản phát sinh' : 'Khoản phát sinh'} · ${fam.name}`}>
      <div className="space-y-4">
        <p className="text-center text-[14px] text-muted">Tiền in đề cương, mua đồ hộ… cộng vào phiếu học phí, không tính vào thu nhập dạy</p>
        <Field label="Tên khoản">
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="VD: In đề cương ôn thi" maxLength={60} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {QUICK.map((q) => (
            <button key={q} type="button" className={'rounded-full px-3 py-1 text-[13px] font-medium ' + (label === q ? 'bg-primary text-white' : 'bg-black/5 dark:bg-white/10')} onClick={() => setLabel(q)}>{q}</button>
          ))}
        </div>
        <MoneyInput label="Số tiền" value={amount} onChange={setAmount} />
        <Field label="Ngày"><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <button className="btn btn-primary w-full" onClick={save}>{edit ? 'Lưu thay đổi' : 'Thêm vào phiếu'}</button>
        {edit && <button className="btn btn-danger w-full" onClick={remove}><Trash2 className="h-4 w-4" /> Xoá khoản này</button>}
      </div>
    </Sheet>
  )
}
