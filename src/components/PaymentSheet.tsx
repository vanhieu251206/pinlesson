import { useEffect, useState } from 'react'
import type { Family, PayMethod } from '@/data/types'
import { useDB } from '@/data/store'
import { addPayment } from '@/data/actions'
import { balance } from '@/lib/billing'
import { packageAmount } from '@/lib/insights'
import { today } from '@/lib/date'
import { fmt } from '@/lib/money'
import { Choice, Field, MoneyInput, Sheet, useToast } from '@/components/ui'

export function PaymentSheet({ fam, opened, onClose, suggest }: { fam: Family; opened: boolean; onClose: () => void; suggest?: number }) {
  const db = useDB()
  const toast = useToast()
  const bal = balance(db, fam)
  const [amount, setAmount] = useState(0)
  const [method, setMethod] = useState<PayMethod>('bank')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  useEffect(() => { if (opened) { setAmount(suggest ?? Math.max(0, bal)); setDate(today()); setNote('') } }, [opened]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    if (amount <= 0) return toast('Nhập số tiền', 'err')
    addPayment({ familyId: fam.id, amount, method, date, note: note.trim() || undefined })
    const left = bal - amount
    toast(left > 0 ? `Đã ghi. Còn thiếu ${fmt(left)}` : left < 0 ? `Đã ghi. Dư ${fmt(-left)} trừ tháng sau` : 'Đã ghi. Thu đủ rồi!')
    onClose()
  }
  return (
    <Sheet opened={opened} onClose={onClose} title={`Ghi nhận tiền · ${fam.name}`}>
      <div className="space-y-4">
        <p className="text-center text-[14px] text-muted">{bal > 0 ? `Đang nợ ${fmt(bal)}` : bal < 0 ? `Đang dư ${fmt(-bal)}` : 'Không nợ'} · trả thiếu, trả dư hay trả trước đều được</p>
        <MoneyInput label="Số tiền nhận" value={amount} onChange={setAmount} quick={[...new Set([suggest || 0, Math.max(0, bal), fam.billing === 'package' ? packageAmount(db, fam) : 0].filter((x) => x > 0))]} />
        <Choice value={method} onChange={setMethod} options={[{ v: 'bank', label: 'Chuyển khoản' }, { v: 'cash', label: 'Tiền mặt' }]} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ngày nhận"><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Ghi chú"><input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: trả trước T1" /></Field>
        </div>
        <button className="btn btn-success w-full" onClick={save}>Lưu</button>
      </div>
    </Sheet>
  )
}
