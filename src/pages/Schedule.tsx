import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { ensureSessions, useDB } from '@/data/store'
import { addDays, addMonths, fmtDay, fmtMonth, monthOf, today, weekday } from '@/lib/date'
import { byTime } from '@/lib/schedule'
import { Screen, Segmented, useMinWidth } from '@/components/ui'
import { AddSessionSheet, SessionRow } from '@/components/SessionRow'
import { SessionSheet } from '@/components/SessionSheet'
import { GroupSheet } from '@/components/GroupSheet'
import { MonthGrid, TimeGrid } from '@/components/CalendarGrid'

type View = 'day' | '3day' | 'week' | 'month' | 'list'
const VIEW_KEY = 'pinlesson.calView'
const monday = (d: string) => addDays(d, -((weekday(d) + 6) % 7))
const dm = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`

/** Lịch kiểu Google Calendar: Ngày / 3 ngày / Tuần / Tháng + Danh sách */
export default function Schedule() {
  const db = useDB()
  const wide = useMinWidth(768)
  const t = today()
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || (matchMedia('(min-width: 768px)').matches ? 'week' : '3day'))
  const [anchor, setAnchor] = useState(t)
  const [open, setOpen] = useState<string | null>(null)
  const [group, setGroup] = useState<string[] | null>(null)
  const [create, setCreate] = useState<{ date: string; start?: string } | null>(null)
  const pick = (v: View) => { setView(v); localStorage.setItem(VIEW_KEY, v) }

  const days = view === 'day' ? [anchor]
    : view === '3day' ? [0, 1, 2].map((i) => addDays(anchor, i))
    : [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday(anchor), i))
  const month = monthOf(anchor)
  const rangeFrom = view === 'month' ? addDays(month + '-01', -7) : days[0]
  const rangeTo = view === 'month' ? addDays(month + '-01', 42) : days[days.length - 1]

  // khoảng tương lai xa: sinh buổi theo lịch cố định khi xem tới
  useEffect(() => {
    if (rangeTo < t) return
    ensureSessions(rangeFrom < addDays(t, -31) ? addDays(t, -31) : rangeFrom, rangeTo)
  }, [rangeFrom, rangeTo, t])

  const step = (n: number) => setAnchor(view === 'month' ? addMonths(month, n) + '-01'
    : addDays(anchor, n * (view === 'day' ? 1 : view === '3day' ? 3 : 7)))
  const label = view === 'month' ? fmtMonth(month)
    : view === 'day' ? fmtDay(anchor)
    : `${dm(days[0])} – ${dm(days[days.length - 1])}/${days[days.length - 1].slice(0, 4)}`
  const inRange = view === 'month' ? monthOf(t) === month : days.includes(t)
  const ss = [...db.sessions].sort(byTime)
  const count = view === 'month' ? ss.filter((s) => monthOf(s.date) === month && s.status !== 'cancelled').length
    : ss.filter((s) => days.includes(s.date) && s.status !== 'cancelled').length

  return (
    <Screen title="Lịch dạy" wide={view !== 'list'} right={
      <div className="flex items-center gap-2">
        {!inRange && <button className="btn btn-ghost btn-sm" onClick={() => setAnchor(t)}>Hôm nay</button>}
        <button className="btn btn-primary btn-sm" aria-label="Thêm buổi" onClick={() => setCreate({ date: view === 'month' || inRange ? t : days[0] })}><Plus className="h-4 w-4" />{wide && 'Thêm buổi'}</button>
      </div>
    }>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button aria-label="Trước" className="btn btn-ghost !min-h-9 !px-2" onClick={() => step(-1)}><ChevronLeft className="h-5 w-5" /></button>
          <button aria-label="Sau" className="btn btn-ghost !min-h-9 !px-2" onClick={() => step(1)}><ChevronRight className="h-5 w-5" /></button>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[18px] leading-tight font-bold">{label}</div>
          <div className="text-[13px] text-muted">{count} buổi</div>
        </div>
        <div className="w-full md:w-[440px]">
          <Segmented label="Chế độ xem" value={view} onChange={pick} options={[
            { v: 'day', label: 'Ngày' }, { v: '3day', label: '3 ngày' }, { v: 'week', label: 'Tuần' }, { v: 'month', label: 'Tháng' }, { v: 'list', label: 'Danh sách' },
          ]} />
        </div>
      </div>

      {view === 'month' && <MonthGrid month={month} onOpen={setOpen} onOpenGroup={setGroup} onPickDay={(d) => { setAnchor(d); pick('day') }} />}
      {(view === 'day' || view === '3day' || view === 'week') && (
        <>
          <TimeGrid days={days} onOpen={setOpen} onOpenGroup={setGroup} onCreate={(date, start) => setCreate({ date, start })} />
          <p className="text-center text-[12px] text-muted">Chạm vào ô trống để thêm buổi đúng giờ đó · chạm vào buổi để xem chi tiết · ✓ = đã dạy · gạch chéo = nghỉ</p>
        </>
      )}
      {view === 'list' && days.map((d) => {
        const list = ss.filter((s) => s.date === d)
        return (
          <section key={d}>
            <h2 className={'mb-1.5 px-1 text-[14px] font-semibold ' + (d === t ? 'text-primary' : 'text-muted')}>{fmtDay(d)}{d === t && ' · Hôm nay'}</h2>
            {list.length
              ? <div className="space-y-2">{list.map((s) => <SessionRow key={s.id} s={s} onOpen={setOpen} />)}</div>
              : <div className="px-1 text-[13px] text-muted">Trống</div>}
          </section>
        )
      })}

      <SessionSheet id={open} onClose={() => setOpen(null)} />
      <GroupSheet ids={group} onClose={() => setGroup(null)} onOpen={(id) => setTimeout(() => setOpen(id), 250)} />
      <AddSessionSheet opened={!!create} date={create?.date} start={create?.start} kind="regular" onClose={() => setCreate(null)} onCreated={setOpen} />
    </Screen>
  )
}
