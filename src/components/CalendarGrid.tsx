import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { Session } from '@/data/types'
import { useDB } from '@/data/store'
import { WD, addDays, monthOf, today, weekday } from '@/lib/date'
import { colorOf, useMinWidth } from '@/components/ui'
import { isLive } from '@/components/SessionRow'
import { groupByTime, groupStatus } from '@/lib/schedule'

/** Màu ô "lớp" (nhiều bé từ nhiều nhà học chung giờ) */
const GROUP_COLOR = '#4f46e5'

const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
const pad = (n: number) => String(n).padStart(2, '0')

/** Xếp các buổi chồng giờ thành nhiều làn (như Google Calendar) */
export function layoutDay(list: Session[]) {
  const ss = [...list].sort((a, b) => toMin(a.start) - toMin(b.start) || b.minutes - a.minutes)
  const out = new Map<string, { lane: number; lanes: number }>()
  let cluster: Session[] = []
  let clusterEnd = -1
  let laneEnds: number[] = []
  const flush = () => { for (const s of cluster) out.get(s.id)!.lanes = laneEnds.length; cluster = []; laneEnds = [] }
  for (const s of ss) {
    const a = toMin(s.start), b = a + s.minutes
    if (a >= clusterEnd) flush()
    let lane = laneEnds.findIndex((e) => e <= a)
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(b) } else laneEnds[lane] = b
    out.set(s.id, { lane, lanes: 1 })
    cluster.push(s)
    clusterEnd = Math.max(clusterEnd, b)
  }
  flush()
  return out
}

/** Lưới giờ: N cột ngày × các giờ trong ngày */
export function TimeGrid({ days, onOpen, onOpenGroup, onCreate }: { days: string[]; onOpen: (id: string) => void; onOpenGroup?: (ids: string[]) => void; onCreate: (date: string, start: string) => void }) {
  const db = useDB()
  const t = today()
  const wide = useMinWidth(768)
  const H = wide ? 56 : 48 // px mỗi giờ
  const [now, setNow] = useState(new Date())
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(i) }, [])
  const ss = db.sessions.filter((s) => days.includes(s.date))
  // khung giờ hiển thị: theo các buổi trong khoảng, tối thiểu 7h–21h
  const from = Math.max(0, Math.min(7, ...ss.map((s) => Math.floor(toMin(s.start) / 60) - 1)))
  const to = Math.min(24, Math.max(21, ...ss.map((s) => Math.ceil((toMin(s.start) + s.minutes) / 60) + 1)))
  const hours = Array.from({ length: to - from }, (_, i) => from + i)
  const scroller = useRef<HTMLDivElement>(null)

  // như Google Calendar: mở ra là thấy ngay buổi đầu tiên / giờ hiện tại, không phải cuộn qua buổi sáng trống
  const firstMin = Math.min(...ss.filter((x) => x.status !== 'cancelled').map((x) => toMin(x.start)), days.includes(t) ? now.getHours() * 60 : 24 * 60)
  const key = days.join()
  useEffect(() => {
    const el = scroller.current
    if (!el || firstMin >= 24 * 60) return
    el.scrollTop = Math.max(0, ((firstMin - from * 60) / 60 - 0.75) * H)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (id: string) => db.families.find((f) => f.id === id)?.name || ''
  const kids = (s: Session) => s.attendees.map((a) => db.students.find((x) => x.id === a.studentId)?.name).filter(Boolean).join(' + ')
  /** tên chính trên lịch: học sinh; chưa gắn học sinh thì dùng tên gia đình */
  const title = (s: Session) => kids(s) || nameOf(s.familyId)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  /** 7 cột trên điện thoại: cột hẹp → chữ nhỏ hơn cho vừa tên */
  const tight = !wide && days.length >= 5

  return (
    <div className="card overflow-hidden !p-0">
      {/* hàng tiêu đề ngày */}
      <div className="grid border-b border-black/[.06] dark:border-white/10" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(0, 1fr))` }}>
        <span />
        {days.map((d) => (
          <div key={d} className="flex flex-col items-center py-2">
            <span className={'text-[11px] font-semibold ' + (d === t ? 'text-primary' : 'text-muted')}>{WD[weekday(d)]}</span>
            <span className={'mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-[17px] font-semibold tabular ' + (d === t ? 'bg-primary text-white' : '')}>{Number(d.slice(8))}</span>
          </div>
        ))}
      </div>
      <div ref={scroller} data-testid="cal-scroll" className="overflow-y-auto overscroll-contain" style={{ maxHeight: 'max(360px, calc(100dvh - 330px))' }}>
      <div className="relative grid" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(0, 1fr))` }}>
        {/* cột giờ */}
        <div className="relative" style={{ height: hours.length * H }}>
          {hours.map((h, i) => i > 0 && (
            <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[11px] text-muted tabular" style={{ top: i * H }}>{pad(h)}:00</span>
          ))}
        </div>
        {days.map((d) => {
          const list = ss.filter((s) => s.date === d)
          const groups = groupByTime(list)
          const lay = layoutDay(groups.map((g) => g[0]))
          return (
            <div key={d} data-testid={'day-' + d}
              className={'relative cursor-pointer border-l border-black/[.06] dark:border-white/10 ' + (d === t ? 'bg-primary/[.03]' : '')}
              style={{ height: hours.length * H, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${H - 1}px, rgb(127 127 127 / .14) ${H - 1}px ${H}px)` }}
              onClick={(e) => {
                if (e.target !== e.currentTarget) return
                const y = e.nativeEvent.offsetY
                const m = Math.floor((from * 60 + (y / H) * 60) / 30) * 30
                onCreate(d, `${pad(Math.floor(m / 60))}:${pad(m % 60)}`)
              }}>
              {groups.map((g) => {
                const s = g[0]
                const many = g.length > 1
                const L = lay.get(s.id)!
                const st = groupStatus(g)
                const c = many ? GROUP_COLOR : colorOf(nameOf(s.familyId))
                const kidCount = g.reduce((t, x) => t + x.attendees.length, 0)
                const head = many ? `Lớp ${kidCount} bé` : title(s)
                const sub = many ? g.map(title).join(', ') : nameOf(s.familyId)
                const top = ((toMin(s.start) - from * 60) / 60) * H
                const h = Math.max(22, (s.minutes / 60) * H - 2)
                const live = isLive(s, now)
                return (
                  <button key={s.id} onClick={() => (many && onOpenGroup ? onOpenGroup(g.map((x) => x.id)) : onOpen(s.id))} data-testid={many ? 'cal-group' : 'cal-event'} aria-label={`${head} · ${sub} ${s.start}`}
                    className={'absolute flex flex-col items-start justify-start overflow-hidden rounded-md px-1 py-0.5 text-left leading-tight transition hover:brightness-95 active:scale-[.98] '
                      + (tight ? 'text-[11px] ' : 'text-[12px] ') + (live ? 'ring-2 ring-emerald-500 ring-offset-1 ' : '')}
                    style={{
                      top, height: h,
                      left: `calc(${(L.lane / L.lanes) * 100}% + 1px)`, width: `calc(${100 / L.lanes}% - 3px)`,
                      // như Google Calendar: khối màu đặc, chữ trắng; buổi nghỉ thì nhạt + sọc
                      backgroundColor: st === 'cancelled' ? c + '24' : c, color: st === 'cancelled' ? c : '#fff',
                      backgroundImage: st === 'cancelled' ? 'repeating-linear-gradient(135deg, transparent 0 6px, rgb(127 127 127 / .18) 6px 8px)' : undefined,
                    }}>
                    {/* thẻ chỉ ghi tên, chi tiết (giờ, gia đình…) xem khi chạm vào thẻ; không bẻ đôi một từ ("Nad/al") */}
                    <span className={'block w-full font-semibold ' + (st === 'cancelled' ? 'line-through' : '')} style={{ overflowWrap: 'normal', wordBreak: 'normal' }}>
                      {st === 'done' && <Check className="mr-0.5 inline h-3 w-3 align-[-2px]" strokeWidth={3} />}{head}
                    </span>
                  </button>
                )
              })}
              {d === t && nowMin >= from * 60 && nowMin <= to * 60 && (
                <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: ((nowMin - from * 60) / 60) * H }}>
                  <span className="-ml-1 h-2.5 w-2.5 rounded-full bg-red-500" /><span className="h-[2px] flex-1 bg-red-500" />
                </div>
              )}
            </div>
          )
        })}
      </div>
      </div>
    </div>
  )
}

/** Lưới tháng: 6 tuần × 7 ngày, mỗi ô vài buổi, chạm ô → xem ngày đó */
export function MonthGrid({ month, onPickDay, onOpen, onOpenGroup }: { month: string; onPickDay: (d: string) => void; onOpen: (id: string) => void; onOpenGroup?: (ids: string[]) => void }) {
  const db = useDB()
  const t = today()
  const first = month + '-01'
  const start = addDays(first, -((weekday(first) + 6) % 7))
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const rows = cells[35].slice(0, 7) === month ? 6 : 5
  const nameOf = (id: string) => db.families.find((f) => f.id === id)?.name || ''
  const title = (s: Session) => s.attendees.map((a) => db.students.find((x) => x.id === a.studentId)?.name).filter(Boolean).join(' + ') || nameOf(s.familyId).replace(/^Nhà /, '')
  return (
    <div className="card overflow-hidden !p-0">
      <div className="grid grid-cols-7 border-b border-black/[.06] dark:border-white/10">
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => <span key={w} className="py-2 text-center text-[11px] font-semibold text-muted">{w}</span>)}
      </div>
      <div className="grid grid-cols-7">
        {cells.slice(0, rows * 7).map((d) => {
          const list = groupByTime(db.sessions.filter((s) => s.date === d).sort((a, b) => a.start.localeCompare(b.start)))
          const other = monthOf(d) !== month
          return (
            <div key={d} role="button" tabIndex={0} onClick={() => onPickDay(d)} onKeyDown={(e) => e.key === 'Enter' && onPickDay(d)}
              className={'min-h-[86px] cursor-pointer border-r border-b border-black/[.06] p-1 text-left transition hover:bg-black/[.02] md:min-h-[110px] dark:border-white/10 ' + (other ? 'opacity-40' : '')}>
              <span className={'mx-auto mb-0.5 flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-semibold tabular md:mx-0 ' + (d === t ? 'bg-primary text-white' : '')}>{Number(d.slice(8))}</span>
              <div className="space-y-0.5">
                {list.slice(0, 3).map((g) => {
                  const s = g[0]
                  const many = g.length > 1
                  const st = groupStatus(g)
                  const c = many ? GROUP_COLOR : colorOf(nameOf(s.familyId))
                  return (
                    <button key={s.id} onClick={(e) => { e.stopPropagation(); if (many && onOpenGroup) onOpenGroup(g.map((x) => x.id)); else onOpen(s.id) }}
                      className={'flex w-full items-center gap-1 truncate rounded px-1 py-[1px] text-left text-[10px] md:text-[11px] ' + (st === 'cancelled' ? 'line-through opacity-60' : '')}
                      style={{ background: st === 'done' ? c : c + '24', color: st === 'done' ? '#fff' : undefined }}>
                      <span className="hidden tabular md:inline">{s.start}</span>
                      <span className="truncate font-medium">{many ? `Lớp ${g.reduce((t, x) => t + x.attendees.length, 0)} bé` : title(s)}</span>
                    </button>
                  )
                })}
                {list.length > 3 && <span className="block px-1 text-[10px] text-muted">+{list.length - 3} buổi</span>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
