import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { Family, PayMethod, Payment } from '@/data/types'
import { useDB } from '@/data/store'
import { addPayment, deletePayment, updatePayment, withUndo } from '@/data/actions'
import { balance } from '@/lib/billing'
import { packageAmount } from '@/lib/insights'
import { today } from '@/lib/date'
import { fmt } from '@/lib/money'
import { Choice, Field, MoneyInput, Sheet, useConfirm, useToast } from '@/components/ui'

/** Ghi nhận tiền mới, hoặc sửa / xoá khoản đã ghi (truyền `edit`) */
export function PaymentSheet({ fam, opened, onClose, suggest, edit }: { fam: Family; opened: boolean; onClose: () => void; suggest?: number; edit?: Payment | null }) {
  const db = useDB()
  const toast = useToast()
  const confirm = useConfirm()
  // khi sửa: số nợ tính như thể chưa có khoản này
  const bal = balance(db, fam) + (edit?.amount ?? 0)
  const [amount, setAmount] = useState(0)
  const [method, setMethod] = useState<PayMethod>('bank')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!opened) return
    if (edit) { setAmount(edit.amount); setMethod(edit.method); setDate(edit.date); setNote(edit.note || '') }
    else { setAmount(suggest ?? Math.max(0, bal)); setMethod('bank'); setDate(today()); setNote('') }
  }, [opened, edit?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    if (amount <= 0) return toast('Nhập số tiền', 'err')
    const data = { amount, method, date, note: note.trim() || undefined }
    const undo = withUndo(() => edit ? updatePayment(edit.id, data) : addPayment({ familyId: fam.id, ...data }))
    const left = bal - amount
    const head = edit ? 'Đã sửa' : 'Đã ghi'
    // số dư tính gộp mọi tháng (không riêng kỳ đang sửa) → ghi rõ để khỏi hiểu nhầm
    toast(left > 0 ? `${head}. Tổng còn nợ (mọi tháng) ${fmt(left)}` : left < 0 ? `${head}. Đang dư ${fmt(-left)}, trừ vào kỳ sau` : `${head}. Đã thu đủ tất cả!`, 'ok', undo)
    onClose()
  }
  const remove = async () => {
    if (!edit) return
    if (await confirm({ title: 'Xoá khoản tiền này?', text: `${fmt(edit.amount)} sẽ được tính lại vào số còn nợ.`, ok: 'Xoá', danger: true })) {
      const undo = withUndo(() => deletePayment(edit.id)); toast('Đã xoá', 'ok', undo); onClose()
    }
  }
  return (
    <Sheet opened={opened} onClose={onClose} title={`${edit ? 'Sửa khoản tiền' : 'Ghi nhận tiền'} · ${fam.name}`}>
      <div className="space-y-4">
        <p className="text-center text-[14px] text-muted">{bal > 0 ? `${edit ? 'Chưa tính khoản này: nợ' : 'Đang nợ'} ${fmt(bal)}` : bal < 0 ? `Đang dư ${fmt(-bal)}` : 'Không nợ'}{edit ? '' : ' · trả thiếu, trả dư hay trả trước đều được'}</p>
        <MoneyInput label="Số tiền nhận" value={amount} onChange={setAmount} quick={[...new Set([suggest || 0, Math.max(0, bal), fam.billing === 'package' ? packageAmount(db, fam) : 0].filter((x) => x > 0))]} />
        <Choice value={method} onChange={setMethod} options={[{ v: 'bank', label: 'Chuyển khoản' }, { v: 'cash', label: 'Tiền mặt' }]} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ngày nhận"><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Ghi chú"><input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: trả trước T1" /></Field>
        </div>
        <button className="btn btn-success w-full" onClick={save}>{edit ? 'Lưu thay đổi' : 'Lưu'}</button>
        {edit && <button className="btn btn-danger w-full" onClick={remove}><Trash2 className="h-4 w-4" /> Xoá khoản này</button>}
      </div>
    </Sheet>
  )
}
