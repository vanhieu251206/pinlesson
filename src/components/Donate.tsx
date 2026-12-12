import { useState } from 'react'
import { Check, Copy, HandHeart, Rocket } from 'lucide-react'
import { type Donate, type Goal, donateVisible, useConfig } from '@/lib/config'
import { bankName, vietQrUrl } from '@/lib/invoice'
import { fmt } from '@/lib/money'
import { NavRow, Sheet, copyText, useToast } from '@/components/ui'

export const sumOf = (xs: { amount: number }[]) => xs.reduce((t, x) => t + (Number(x.amount) || 0), 0)

/** Chia số đã nhận lần lượt vào từng mục tiêu theo thứ tự. Mục đã đánh dấu "đạt" luôn đầy. */
export function goalProgress(goals: Goal[], received: number) {
  let left = received
  return goals.map((g) => {
    const filled = g.done ? g.amount : Math.max(0, Math.min(g.amount, left))
    if (!g.done) left -= filled
    return { ...g, filled, pct: g.amount ? Math.round((filled / g.amount) * 100) : 0 }
  })
}

const dm = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

/** Dòng "Ủng hộ phát hành app" trong Cài đặt (ẩn khi Admin tắt hoặc đang ở bản store) */
export function DonateRow() {
  const cfg = useConfig()
  const [open, setOpen] = useState(false)
  if (!donateVisible(cfg)) return null
  const d = cfg.donate
  const next = goalProgress(d.goals, sumOf(d.received)).find((g) => g.pct < 100)
  return (
    <>
      <NavRow icon={<HandHeart />} label={d.title || 'Ủng hộ phát hành app'} value={next ? `Đã được ${next.pct}% · ${next.label}` : 'Tuỳ tâm, app vẫn miễn phí'} onClick={() => setOpen(true)} testId="row-donate" />
      <Sheet opened={open} onClose={() => setOpen(false)} title={d.title || 'Ủng hộ phát hành app'}>
        <DonateBody d={d} />
      </Sheet>
    </>
  )
}

export function DonateBody({ d }: { d: Donate }) {
  const toast = useToast()
  const got = sumOf(d.received)
  const goals = goalProgress(d.goals, got)
  const perks = d.perks.split('\n').map((x) => x.trim()).filter(Boolean)
  const hasBank = !!(d.bankBin && d.bankAcc)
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
          <p className="text-[12px] text-muted">Số đã nhận do mình tự cập nhật sau khi kiểm tra tài khoản, nên có thể trễ vài ngày.</p>
        </div>
      )}

      {perks.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[14px] font-semibold"><Rocket className="h-4 w-4 shrink-0 text-primary" />Bản cài sẽ có thêm</div>
          <ul className="space-y-1.5 text-[14px]">{perks.map((p) => <li key={p} className="flex gap-2"><span className="text-primary">•</span>{p}</li>)}</ul>
        </div>
      )}

      {hasBank && (
        <div className="card flex flex-col items-center gap-2 text-center">
          <img src={vietQrUrl(d.bankBin, d.bankAcc, d.bankHolder, 0, d.memo)} alt="Mã VietQR ủng hộ" className="h-56 w-56 rounded-xl bg-white p-1" />
          <div className="text-[13px] text-muted">{bankName(d.bankBin)} · {d.bankHolder}</div>
          <button className="flex items-center gap-1.5 text-[17px] font-semibold tabular" onClick={() => copyText(d.bankAcc, toast, 'Đã chép số tài khoản')}>{d.bankAcc}<Copy className="h-4 w-4 text-primary" /></button>
          {d.memo && <div className="text-[13px] text-muted">Nội dung: <b className="text-current">{d.memo}</b></div>}
          <p className="text-[12px] text-muted">Số tiền tuỳ bạn. Ủng hộ không kèm quyền lợi gì, app vẫn miễn phí cho tất cả.</p>
        </div>
      )}

      {d.received.length > 0 && (
        <div>
          <div className="lbl">Cảm ơn {d.received.length} người đã ủng hộ</div>
          <div className="list text-[14px]">
            {[...d.received].sort((a, b) => b.date.localeCompare(a.date)).map((r) => (
              <div key={r.id} className="flex gap-3 px-4 py-2.5"><span className="flex-1">{r.label.trim() || 'Ẩn danh'}</span><span className="text-muted tabular">{dm(r.date)}</span><span className="w-24 text-right font-semibold tabular">{fmt(r.amount)}</span></div>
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
