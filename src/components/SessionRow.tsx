import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import type { Session, SessionKind } from '@/data/types'
import { useDB } from '@/data/store'
import { addSession, quickDone } from '@/data/actions'
import { sessionCharge } from '@/lib/billing'
import { WD_LONG, addMinutes, at, fmtDur, nowHM, today } from '@/lib/date'
import { slotFor } from '@/lib/schedule'
import { fmt, short } from '@/lib/money'
import { Badge, Choice, Field, Sheet, colorOf, haptic, useToast } from '@/components/ui'

export const KIND_LABEL: Record<SessionKind, string> = { regular: 'Theo lịch', makeup: 'Dạy bù', extra: 'Học thêm', trial: 'Học thử' }

/** Buổi đang diễn ra? */
export function isLive(s: Session, now = new Date()) {
  const a = at(s.date, s.start).getTime()
  return s.status === 'planned' && now.getTime() >= a && now.getTime() < a + s.minutes * 60000
}

export function SessionRow({ s, onOpen, showDate, quick = true }: { s: Session; onOpen: (id: string) => void; showDate?: string; quick?: boolean }) {
  const db = useDB()
  const toast = useToast()
  const fam = db.families.find((f) => f.id === s.familyId)
  const names = s.attendees.map((a) => {
    const n = db.students.find((x) => x.id === a.studentId)?.name || '?'
    return s.status === 'done' && !a.present ? `${n} vắng` : n
  }).join(' + ')
  const kidNames = s.attendees.map((a) => db.students.find((x) => x.id === a.studentId)?.name).filter(Boolean).join(' + ')
  const live = isLive(s)
  // dòng phụ: môn + tên nhà (bỏ tên nhà nếu trùng tên bé, vd nhà tự đặt tên "Minh")
  const sub = [s.subject, fam?.name !== kidNames ? fam?.name : undefined].filter(Boolean).join(' · ')
  const canQuick = quick && s.status === 'planned' && s.date <= today()
  const amt = sessionCharge(s)
  const c = colorOf(fam?.name || '')

  const done = (e: React.MouseEvent) => {
    e.stopPropagation()
    haptic(18)
    const undo = quickDone([s.id])
    toast(`Đã ghi buổi ${kidNames || fam?.name} · ${fmt(sessionCharge({ ...s, status: 'done', attendees: s.attendees.map((a) => ({ ...a, present: true })) }))}`, 'ok', undo)
  }

  return (
    <div className={'card relative flex items-center gap-3 !p-0 transition ' + (s.status === 'cancelled' ? 'opacity-70' : '')}>
      <button onClick={() => onOpen(s.id)} data-testid="session-row" aria-label={`${kidNames} · ${fam?.name} ${s.start}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-3 pl-3 text-left active:bg-black/[.03] dark:active:bg-white/5">
        <span className="w-1 self-stretch rounded-full" style={{ background: c }} />
        <span className="w-[52px] shrink-0 whitespace-nowrap tabular">
          {showDate && <span className="block text-[11px] font-medium text-muted">{showDate}</span>}
          <span className="block text-[16px] font-semibold">{s.start}</span>
          <span className="block text-[12px] text-muted">{addMinutes(s.start, s.minutes)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className={'block truncate text-[16px] font-semibold ' + (s.status === 'cancelled' ? 'line-through decoration-1' : '')}>{names || fam?.name}</span>
          {(live || sub) && <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
            {live && <span className="live-dot h-2 w-2 shrink-0 rounded-full bg-emerald-500" />}
            <span className="truncate">{live ? 'Đang dạy' + (sub ? ' · ' : '') : ''}{sub}</span>
          </span>}
          {(s.kind !== 'regular' || s.status !== 'planned') && (
            <span className="mt-1 flex flex-wrap gap-1">
              {s.kind !== 'regular' && <Badge tone="blue">{KIND_LABEL[s.kind]}</Badge>}
              {s.status === 'done' && <Badge tone="green"><Check className="h-3 w-3" strokeWidth={3} />Đã dạy · {short(amt)}</Badge>}
              {s.status === 'cancelled' && <Badge tone="amber">Nghỉ{amt ? ` · thu ${short(amt)}` : ''}</Badge>}
            </span>
          )}
        </span>
      </button>
      {canQuick ? (
        <button onClick={done} aria-label={`Chốt đã dạy ${fam?.name} ${s.start}`}
          className="mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/30 transition active:scale-90 active:bg-emerald-500 active:text-white dark:text-emerald-400">
          <Check className="h-5 w-5" strokeWidth={2.6} />
        </button>
      ) : <span className="w-3" />}
    </div>
  )
}

/** Thêm buổi: trùng lịch cố định thì tự tính là buổi theo lịch; không thì hỏi dạy bù / học thêm / học thử / buổi thường lẻ */
export function AddSessionSheet({ opened, onClose, familyId, kind: kind0 = 'extra', onCreated, date: date0, start: start0 }:
  { opened: boolean; onClose: () => void; familyId?: string; kind?: SessionKind; onCreated?: (id: string) => void; date?: string; start?: string }) {
  const db = useDB()
  const toast = useToast()
  const fams = db.families.filter((f) => !f.archived)
  const [fid, setFid] = useState(familyId || fams[0]?.id || '')
  const [kind, setKind] = useState<SessionKind>(kind0)
  const [date, setDate] = useState(today())
  const [start, setStart] = useState(nowHM().slice(0, 3) + '00')
  const [mins, setMins] = useState(90)
  const kids = db.students.filter((s) => s.familyId === fid && s.status !== 'stopped')
  const [picked, setPicked] = useState<string[]>([])
  useEffect(() => {
    if (!opened) return
    const f = familyId || fams[0]?.id || ''
    setFid(f); setKind(kind0); setDate(date0 || today())
    // giờ & thời lượng gợi ý theo lịch cố định của nhà đó
    const slot = db.slots.find((s) => s.familyId === f && !s.until)
    setStart(start0 || slot?.start || nowHM().slice(0, 3) + '00'); setMins(slot?.minutes || 90)
  }, [opened]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPicked(db.students.filter((s) => s.familyId === fid && s.status === 'active').map((s) => s.id)) }, [fid]) // eslint-disable-line react-hooks/exhaustive-deps

  // trùng thứ của lịch cố định mà ngày đó lịch chưa có buổi → tự tính là buổi theo lịch, khỏi hỏi loại buổi
  const match = kind === 'extra' || kind === 'regular' ? slotFor(db, fid, date, start) : undefined
  const save = () => {
    if (!fid) return toast('Chưa có học sinh nào', 'err')
    if (!picked.length) return toast('Chọn ít nhất 1 bé', 'err')
    const id = addSession(fid, kind, date, start, mins, picked)
    haptic()
    toast(match ? 'Đã thêm buổi theo lịch' : 'Đã thêm buổi ' + (kind === 'regular' ? '' : KIND_LABEL[kind].toLowerCase()))
    onClose()
    onCreated?.(id)
  }
  return (
    <Sheet opened={opened} onClose={onClose} title={kind0 === 'makeup' ? 'Xếp buổi dạy bù' : 'Thêm buổi'}>
      <div className="space-y-4">
        {!familyId && <Field label="Học sinh">
          <select className="field" value={fid} onChange={(e) => setFid(e.target.value)}>
            {fams.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>}
        {kids.length > 1 && <Field label="Bé học">
          <div className="flex flex-wrap gap-2">
            {kids.map((k) => {
              const on = picked.includes(k.id)
              return <button type="button" key={k.id} aria-pressed={on} className={'chip ' + (on ? 'chip-on' : '')}
                onClick={() => setPicked(on ? picked.filter((x) => x !== k.id) : [...picked, k.id])}>{on ? '✓ ' : ''}{k.name}</button>
            })}
          </div>
        </Field>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ngày"><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Giờ"><input type="time" className="field" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        </div>
        <Field label="Thời lượng"><Choice value={mins} onChange={setMins} options={[60, 90, 120].map((d) => ({ v: d, label: fmtDur(d) }))} /></Field>
        {match ? (
          <p className="rounded-2xl bg-emerald-500/10 p-3 text-[14px]" data-testid="slot-match">
            Đúng lịch <b>{WD_LONG[match.weekday]} {match.start}</b>{match.subject ? ` (${match.subject})` : ''}: tính là <b>buổi theo lịch</b>, không phải phát sinh.
          </p>
        ) : (
          <Field label="Buổi này không có trong lịch, là buổi gì?">
            <Choice value={kind} onChange={setKind} options={(['makeup', 'extra', 'trial', 'regular'] as SessionKind[]).map((k) => ({ v: k, label: k === 'regular' ? 'Buổi thường' : KIND_LABEL[k] }))} />
          </Field>
        )}
        {!match && <p className="text-[13px] text-muted">
          {kind === 'makeup' && 'Buổi dạy bù trừ 1 buổi đang nợ, tính tiền như buổi thường.'}
          {kind === 'extra' && 'Buổi học thêm ngoài lịch (vd ôn thi), tính tiền riêng kể cả nhà trả trọn tháng.'}
          {kind === 'trial' && 'Buổi học thử mặc định 0đ, sửa được khi chốt buổi.'}
          {kind === 'regular' && 'Buổi lẻ ngoài lịch cố định, tính như buổi thường.'}
        </p>}
        <button className="btn btn-primary w-full" onClick={save}>Thêm buổi</button>
      </div>
    </Sheet>
  )
}
