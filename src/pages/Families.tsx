import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, MapPin, Plus, UsersRound } from 'lucide-react'
import { useDB } from '@/data/store'
import { balance, makeupOwed } from '@/lib/billing'
import { WD } from '@/lib/date'
import { short } from '@/lib/money'
import { Avatar, Empty, Screen } from '@/components/ui'

export default function Families() {
  const db = useDB()
  const nav = useNavigate()
  const { fid } = useParams()
  const [showArchived, setShowArchived] = useState(false)
  const list = db.families.filter((f) => !!f.archived === showArchived)
  const archivedCount = db.families.filter((f) => f.archived).length

  return (
    <Screen title="Học sinh" right={<button aria-label="Thêm học sinh" className="btn btn-primary !px-3 !py-2" onClick={() => nav('/family/new')}><Plus className="h-5 w-5" /> Thêm</button>}>
      {!list.length && !showArchived && <Empty icon={<UsersRound className="h-7 w-7" />} text="Thêm học sinh: tên, lịch học, học phí. Anh chị em học cùng thì chung 1 phiếu học phí." />}
      <div className={list.length ? 'list' : ''}>
        {list.map((f) => {
          const kids = db.students.filter((s) => s.familyId === f.id)
          const slots = db.slots.filter((s) => s.familyId === f.id && !s.until)
          const bal = balance(db, f)
          const mk = makeupOwed(db, f.id)
          return (
            <button key={f.id} onClick={() => nav('/family/' + f.id)} aria-current={fid === f.id || undefined} className={'flex w-full items-center gap-3 p-3.5 text-left active:bg-black/[.03] ' + (fid === f.id ? '!bg-primary/[.07]' : '')}>
              <Avatar name={f.name} size={44} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[16px] font-semibold">{f.name}{f.lat != null && <MapPin className="h-3.5 w-3.5 text-primary" />}</span>
                <span className="block truncate text-[13px] text-muted">
                  {kids.map((k) => k.name + (k.status === 'paused' ? ' (tạm nghỉ)' : k.status === 'stopped' ? ' (đã dừng)' : '')).join(', ') || 'Chưa có bé'}
                </span>
                <span className="block truncate text-[12px] text-muted">
                  {slots.map((s) => `${WD[s.weekday]} ${s.start}`).join(' · ') || 'Chưa có lịch cố định'}{mk > 0 && ` · nợ ${mk} buổi bù`}
                </span>
              </span>
              <span className="text-right">
                {bal > 0 && <span className="block text-[14px] font-semibold text-red-500">{short(bal)}</span>}
                {bal < 0 && <span className="block text-[12px] text-emerald-600">dư {short(-bal)}</span>}
              </span>
              <ChevronRight className="h-4 w-4 text-muted" />
            </button>
          )
        })}
      </div>
      {archivedCount > 0 && (
        <button className="w-full py-2 text-center text-[14px] text-primary" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? '← Đang dạy' : `Đã ngưng dạy (${archivedCount})`}
        </button>
      )}
    </Screen>
  )
}
