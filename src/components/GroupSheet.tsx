import { CheckCheck } from 'lucide-react'
import { useDB } from '@/data/store'
import { quickDone } from '@/data/actions'
import { addMinutes, fmtDay, today } from '@/lib/date'
import { Sheet, haptic, useToast } from '@/components/ui'
import { SessionRow } from '@/components/SessionRow'

/**
 * Một "lớp" trên lịch = các buổi cùng ngày, cùng giờ (vd 5 bé từ 5 nhà học chung).
 * Chạm 1 bé để sửa riêng (vắng, nhật ký…); "Chốt cả lớp" ghi đã dạy cho mọi buổi chưa chốt.
 * Học phí vẫn tính riêng theo từng nhà.
 */
export function GroupSheet({ ids, onClose, onOpen }: { ids: string[] | null; onClose: () => void; onOpen: (id: string) => void }) {
  const db = useDB()
  const toast = useToast()
  const list = ids ? db.sessions.filter((s) => ids.includes(s.id)) : []
  const s = list[0]
  const open = list.filter((x) => x.status === 'planned')
  const canDone = !!s && s.date <= today() && open.length > 0
  const kids = list.reduce((t, x) => t + x.attendees.length, 0)
  return (
    <Sheet opened={!!s} onClose={onClose} title={s ? `Lớp ${s.start}–${addMinutes(s.start, s.minutes)}` : ''}>
      {s && (
        <div className="space-y-3" data-testid="group-sheet">
          <p className="text-center text-[13px] text-muted">{fmtDay(s.date)} · {kids} bé · {list.length} nhà · học phí tính riêng từng nhà</p>
          {canDone && (
            <button className="btn btn-primary w-full" onClick={() => {
              haptic(18)
              const undo = quickDone(open.map((x) => x.id))
              toast(`Đã chốt cả lớp · ${open.length} nhà`, 'ok', undo)
              onClose()
            }}><CheckCheck className="h-5 w-5" /> Chốt cả lớp ({open.length} nhà)</button>
          )}
          <p className="px-1 text-[12px] text-muted">Bé nào vắng hoặc cần ghi nhật ký thì chạm vào bé đó.</p>
          <div className="space-y-2">{list.map((x) => <SessionRow key={x.id} s={x} quick={false} onOpen={(id) => { onClose(); onOpen(id) }} />)}</div>
        </div>
      )}
    </Sheet>
  )
}
