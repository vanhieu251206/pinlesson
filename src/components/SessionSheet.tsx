import { useEffect, useState } from 'react'
import { CalendarClock, Check, LoaderCircle, MapPin, RotateCcw, Trash2, Wifi, X } from 'lucide-react'
import type { Attendee, CancelReason, Session } from '@/data/types'
import { useDB } from '@/data/store'
import { canDelete, cancelSession, deleteSession, markDone, moveSession, reopenSession, saveLog, setFamilyLocation, suggestCancel, withUndo } from '@/data/actions'
import { REASON_LABEL, noticeReason, pctOf, sessionCharge } from '@/lib/billing'
import { QUICK_TAGS } from '@/lib/insights'
import { addMinutes, fmtDay, fmtDur, today } from '@/lib/date'
import { getPosition } from '@/lib/geo'
import { fmt } from '@/lib/money'
import { Avatar, Badge, Choice, Field, MoneyInput, Segmented, Sheet, Switch, haptic, useConfirm, useToast } from '@/components/ui'
import { KIND_LABEL } from '@/components/SessionRow'

export { KIND_LABEL }
const DURS = [60, 90, 120]
const REASON_SUB: Record<CancelReason, string> = {
  parent_notice: 'Không tính tiền',
  parent_late: 'Tính theo thỏa thuận của nhà',
  tutor: 'Không tính tiền, nợ 1 buổi bù',
  holiday: 'Không tính tiền, không bù',
}

export function SessionSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const s = useDB().sessions.find((x) => x.id === id)
  return (
    <Sheet opened={!!s} onClose={onClose}>
      {s ? <Body key={s.id + s.status} s={s} onClose={onClose} /> : <div className="h-40" />}
    </Sheet>
  )
}

/** Giữ phần nhật ký đã lưu khi chốt lại điểm danh */
const pickLog = (a?: Attendee) => (a ? { taught: a.taught, homework: a.homework, note: a.note, hwDone: a.hwDone, tags: a.tags } : {})

function Body({ s, onClose }: { s: Session; onClose: () => void }) {
  const db = useDB()
  const toast = useToast()
  const confirm = useConfirm()
  const fam = db.families.find((f) => f.id === s.familyId)!
  const nameOf = (sid: string) => db.students.find((x) => x.id === sid)?.name || '?'
  const [mode, setMode] = useState<'main' | 'cancel' | 'move'>('main')
  const [tab, setTab] = useState<'att' | 'log'>(s.status === 'done' ? 'log' : 'att')
  const [att, setAtt] = useState<Attendee[]>(s.attendees)
  const [mins, setMins] = useState(s.minutes)
  const [online, setOnline] = useState(!!s.online)
  const [editFee, setEditFee] = useState<string | null>(null)

  const [reason, setReason] = useState<CancelReason>(() => noticeReason(fam.policy, s.date, s.start))
  const sug = suggestCancel(fam, s, reason)
  const [cFee, setCFee] = useState(sug.fee)
  const [cMakeup, setCMakeup] = useState(sug.owesMakeup)
  const [cNote, setCNote] = useState(s.note || '')
  useEffect(() => { const x = suggestCancel(fam, s, reason); setCFee(x.fee); setCMakeup(x.owesMakeup) }, [reason]) // eslint-disable-line react-hooks/exhaustive-deps

  const [mDate, setMDate] = useState(s.date)
  const [mStart, setMStart] = useState(s.start)

  const setA = (i: number, p: Partial<Attendee>) => setAtt((a) => a.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const lateFee = (a: Attendee) => pctOf(a.fee, fam.policy.lateChargePct)
  const draftTotal = sessionCharge({ ...s, status: 'done', attendees: att })

  const done = () => {
    if (!att.some((a) => a.present) && !att.some((a) => a.absentFee)) return toast('Không bé nào học: chọn "Nghỉ buổi này"', 'err')
    haptic(18)
    // giữ nhật ký mới nhất (có thể vừa lưu ở tab Nhật ký)
    const latest = db.sessions.find((x) => x.id === s.id)?.attendees || s.attendees
    const undo = withUndo(() => markDone(s.id, att.map((a) => ({ ...a, ...pickLog(latest.find((l) => l.studentId === a.studentId)) })), mins, { online }))
    toast(`Đã ghi buổi · ${fmt(draftTotal)}`, 'ok', undo)
    onClose()
  }

  const head = (
    <div className="pb-3 text-center">
      <div className="text-[19px] font-bold">{fam.name}{s.subject && <span className="font-semibold text-muted"> · {s.subject}</span>}</div>
      <div className="text-[14px] text-muted">
        {fmtDay(s.date)} · {s.start}–{addMinutes(s.start, s.minutes)}
        {s.date !== s.slotDate && s.slotDate && <> · dời từ {fmtDay(s.slotDate)}</>}
      </div>
      <div className="mt-1.5 flex flex-wrap justify-center gap-1">
        {s.kind !== 'regular' && <Badge tone="blue">{KIND_LABEL[s.kind]}</Badge>}
        {s.status === 'done' && <Badge tone="green">Đã dạy · {fmt(sessionCharge(s))}</Badge>}
        {s.online && <Badge><Wifi className="h-3 w-3" />Online</Badge>}
        {s.checkIn && <Badge tone="blue"><MapPin className="h-3 w-3" />
          {s.checkIn.method === 'geo' ? 'Đã đến nơi' : s.checkIn.method === 'tap' ? 'Đã bắt đầu' : 'Ghi tay'} {new Date(s.checkIn.at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</Badge>}
      </div>
    </div>
  )

  /* ---------- Nghỉ buổi ---------- */
  if (mode === 'cancel') return (
    <div className="space-y-4">
      {head}
      <Field label="Lý do nghỉ">
        <div className="list">
          {(Object.keys(REASON_LABEL) as CancelReason[]).map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} aria-label={REASON_LABEL[r]} onClick={() => { haptic(6); setReason(r) }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-black/[.03]">
              <span className={'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ' + (reason === r ? 'border-primary bg-primary' : 'border-black/20 dark:border-white/30')}>
                {reason === r && <span className="h-2 w-2 rounded-full bg-white" />}
              </span>
              <span className="flex-1"><span className="block text-[15px] font-medium">{REASON_LABEL[r]}</span><span className="block text-[13px] text-muted">{REASON_SUB[r]}</span></span>
            </button>
          ))}
        </div>
      </Field>
      <p className="rounded-2xl bg-primary/[.07] px-3.5 py-2.5 text-[13px]">
        Thỏa thuận với nhà này: báo trước ≥ {fam.policy.noticeHours} tiếng thì không tính{fam.policy.makeupOnNotice ? ' và được dạy bù' : ''}; báo muộn thu {fam.policy.lateChargePct}%.
      </p>
      <MoneyInput label="Phí tính cho buổi nghỉ" value={cFee} onChange={setCFee} />
      <div className="card !py-2"><Switch on={cMakeup} onChange={setCMakeup} label="Cộng 1 buổi nợ dạy bù" sub="Xếp buổi “Dạy bù” sau để trừ" /></div>
      <Field label="Ghi chú"><input className="field" value={cNote} onChange={(e) => setCNote(e.target.value)} placeholder="VD: bé ốm, cả nhà về quê" /></Field>
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button className="btn btn-ghost" onClick={() => setMode('main')}>Quay lại</button>
        <button className="btn btn-primary" onClick={() => {
          haptic(18)
          const undo = withUndo(() => cancelSession(s.id, reason, cFee, cMakeup, cNote))
          toast(cFee ? `Đã ghi nghỉ · thu ${fmt(cFee)}` : 'Đã ghi nghỉ', 'ok', undo); onClose()
        }}>Xác nhận nghỉ</button>
      </div>
    </div>
  )

  /* ---------- Dời buổi ---------- */
  if (mode === 'move') return (
    <div className="space-y-4">
      {head}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ngày"><input type="date" className="field" value={mDate} onChange={(e) => setMDate(e.target.value)} /></Field>
        <Field label="Giờ bắt đầu"><input type="time" className="field" value={mStart} onChange={(e) => setMStart(e.target.value)} /></Field>
      </div>
      <p className="text-[13px] text-muted">Chỉ dời buổi này, lịch cố định hằng tuần giữ nguyên.</p>
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button className="btn btn-ghost" onClick={() => setMode('main')}>Quay lại</button>
        <button className="btn btn-primary" onClick={() => { moveSession(s.id, mDate, mStart, mins); toast(`Đã dời sang ${fmtDay(mDate)} ${mStart}`); setMode('main') }}>Lưu</button>
      </div>
    </div>
  )

  /* ---------- Chính ---------- */
  return (
    <div className="space-y-4">
      {head}
      {fam.lat == null && s.date === today() && <SaveLocation famId={fam.id} famName={fam.name} />}

      {s.status === 'cancelled' ? (
        <>
          <div className="rounded-2xl bg-amber-500/10 p-4 text-[15px]">
            <div className="font-semibold">Đã nghỉ: {REASON_LABEL[s.cancelReason!]}</div>
            <div className="text-muted">{s.cancelFee ? `Thu ${fmt(s.cancelFee)}` : 'Không tính tiền'}{s.owesMakeup ? ' · nợ 1 buổi bù' : ''}</div>
            {s.note && <div className="mt-1">{s.note}</div>}
          </div>
          <button className="btn btn-ghost w-full" onClick={() => { reopenSession(s.id); toast('Đã bỏ ghi nghỉ') }}><RotateCcw className="h-4 w-4" /> Bỏ ghi nghỉ</button>
        </>
      ) : (
        <>
          <Segmented label="Phần" value={tab} onChange={setTab} options={[{ v: 'att', label: 'Điểm danh' }, { v: 'log', label: 'Nhật ký' }]} />
          {tab === 'att' ? (
            <div className="space-y-3">
              <div className="list">
                {att.map((a, i) => (
                  <div key={a.studentId} className="p-3.5">
                    <div className="flex items-center gap-3">
                      <Avatar name={nameOf(a.studentId)} size={38} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] font-semibold">{nameOf(a.studentId)}</span>
                        <button className="text-[13px] text-muted underline decoration-dotted underline-offset-2" onClick={() => setEditFee(editFee === a.studentId ? null : a.studentId)}>
                          {a.present ? `${fmt(a.fee)} · sửa` : a.absentFee ? `Vắng · thu ${fmt(a.absentFee)}` : 'Vắng · không tính'}
                        </button>
                      </span>
                      <div className="flex rounded-full bg-black/[.06] p-0.5 dark:bg-white/10" role="group" aria-label={`Điểm danh ${nameOf(a.studentId)}`}>
                        {([['y', 'Có học'], ['n', 'Vắng']] as const).map(([v, l]) => {
                          const on = (v === 'y') === a.present
                          return <button key={v} aria-pressed={on} onClick={() => { haptic(6); setA(i, { present: v === 'y', absentFee: 0 }) }}
                            className={'rounded-full px-3 py-1.5 text-[13px] font-semibold transition ' + (on ? (v === 'y' ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white') : 'text-muted')}>{l}</button>
                        })}
                      </div>
                    </div>
                    {!a.present && (
                      <div className="mt-2 pl-[50px]">
                        <Switch on={!!a.absentFee} onChange={(v) => setA(i, { absentFee: v ? lateFee(a) : 0 })}
                          label="Nghỉ đột xuất, vẫn tính phí" sub={`Theo thỏa thuận ${fam.policy.lateChargePct}% = ${fmt(lateFee(a))}`} />
                      </div>
                    )}
                    {a.present && editFee === a.studentId && (
                      <div className="mt-2 pl-[50px]"><MoneyInput label={`Học phí buổi của ${nameOf(a.studentId)}`} value={a.fee} onChange={(n) => setA(i, { fee: n })} /></div>
                    )}
                  </div>
                ))}
              </div>
              <Field label="Thời lượng thực tế">
                <div className="flex flex-wrap items-center gap-2">
                  <Choice value={mins} onChange={setMins} options={DURS.map((d) => ({ v: d, label: fmtDur(d) }))} />
                  <input type="number" aria-label="Số phút" className="field !w-20 !py-2 text-center" value={mins} min={15} step={15} onChange={(e) => setMins(Math.max(0, Number(e.target.value) || 0))} />
                  <span className="text-[13px] text-muted">phút</span>
                </div>
              </Field>
              <div className="card !py-2"><Switch on={online} onChange={setOnline} label="Dạy online buổi này" /></div>
            </div>
          ) : <Logs s={s} />}

          <div className="sticky -bottom-6 -mx-4 space-y-2 bg-[var(--bg)]/95 px-4 pt-2 pb-1 backdrop-blur">
            {s.status === 'planned' ? (
              <>
                <button className="btn btn-success w-full !min-h-14 text-[16px]" onClick={done}><Check className="h-5 w-5" strokeWidth={2.6} /> Đã dạy xong · {fmt(draftTotal)}</button>
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn btn-ghost" onClick={() => setMode('cancel')}><X className="h-4 w-4" /> Nghỉ buổi này</button>
                  <button className="btn btn-ghost" onClick={() => setMode('move')}><CalendarClock className="h-4 w-4" /> Đổi ngày giờ</button>
                </div>
              </>
            ) : tab === 'att' && (
              <div className="grid grid-cols-[2fr_1fr] gap-2">
                <button className="btn btn-primary" onClick={done}>Lưu · {fmt(draftTotal)}</button>
                <button className="btn btn-ghost" onClick={() => { reopenSession(s.id); toast('Đã bỏ chốt buổi') }}><RotateCcw className="h-4 w-4" /> Bỏ chốt</button>
              </div>
            )}
          </div>
        </>
      )}

      {canDelete(db, s) && (
        <button className="btn btn-danger btn-sm w-full" onClick={async () => {
          if (await confirm({ title: 'Xoá buổi này?', text: 'Buổi này sẽ bị xoá hẳn.', ok: 'Xoá', danger: true })) { deleteSession(s.id); onClose() }
        }}><Trash2 className="h-4 w-4" /> Xoá buổi này</button>
      )}
    </div>
  )
}

/** Gợi ý lưu vị trí khi nhà chưa có toạ độ và đang có buổi hôm nay */
function SaveLocation({ famId, famName }: { famId: string; famName: string }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [hide, setHide] = useState(false)
  if (hide) return null
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-primary/[.07] p-3">
      <MapPin className="h-5 w-5 shrink-0 text-primary" />
      <span className="flex-1 text-[13px]">Đang ở {famName}? Lưu vị trí để lần sau app tự nhận ra khi bạn đến.</span>
      <button className="btn btn-soft btn-sm" disabled={busy} onClick={async () => {
        setBusy(true)
        try {
          const p = await getPosition()
          setFamilyLocation(famId, p.coords.latitude, p.coords.longitude)
          toast(`Đã lưu vị trí (sai số ~${Math.round(p.coords.accuracy)}m)`); setHide(true)
        } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
      }}>{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : 'Lưu'}</button>
    </div>
  )
}

/* ---------- Nhật ký buổi học ---------- */
function Logs({ s }: { s: Session }) {
  const db = useDB()
  const toast = useToast()
  const present = s.attendees.filter((a) => a.present)
  if (!present.length) return <p className="py-6 text-center text-muted">Không bé nào có mặt.</p>
  return (
    <div className="space-y-3">
      {present.map((a) => {
        const prev = db.sessions
          .filter((x) => x.id !== s.id && x.status === 'done' && (x.date + x.start) < (s.date + s.start))
          .sort((x, y) => (y.date + y.start).localeCompare(x.date + x.start))
          .map((x) => x.attendees.find((y) => y.studentId === a.studentId && y.present && (y.homework || y.taught)))
          .find(Boolean)
        const recent = [...new Set(db.sessions.filter((x) => x.id !== s.id).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start))
          .flatMap((x) => x.attendees.filter((y) => y.studentId === a.studentId && y.taught).map((y) => y.taught!)))].slice(-3)
        return <LogForm key={a.studentId} name={db.students.find((x) => x.id === a.studentId)?.name || '?'} a={a} prev={prev} recent={recent}
          onSave={(log) => { saveLog(s.id, a.studentId, log); haptic(); toast('Đã lưu nhật ký') }} />
      })}
    </div>
  )
}

const HW = [{ v: 'done', label: 'Làm đủ' }, { v: 'partial', label: 'Một phần' }, { v: 'none', label: 'Chưa làm' }] as const

function LogForm({ name, a, prev, recent, onSave }: {
  name: string; a: Attendee; prev?: Attendee; recent: string[]
  onSave: (l: Pick<Attendee, 'taught' | 'homework' | 'note' | 'hwDone' | 'tags'>) => void
}) {
  const [taught, setTaught] = useState(a.taught || '')
  const [hw, setHw] = useState(a.homework || '')
  const [note, setNote] = useState(a.note || '')
  const [hwDone, setHwDone] = useState(a.hwDone)
  const [tags, setTags] = useState<string[]>(a.tags || [])
  const dirty = taught !== (a.taught || '') || hw !== (a.homework || '') || note !== (a.note || '') || hwDone !== a.hwDone || tags.join() !== (a.tags || []).join()
  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-2"><Avatar name={name} size={30} /><span className="font-semibold">{name}</span></div>
      {prev?.homework && (
        <div className="rounded-2xl bg-primary/[.07] p-3">
          <div className="text-[13px]"><span className="text-muted">BTVN buổi trước:</span> <b>{prev.homework}</b></div>
          <div className="mt-2 flex gap-1.5" role="group" aria-label={`Bài tập về nhà của ${name}`}>
            {HW.map((h) => (
              <button key={h.v} aria-pressed={hwDone === h.v} onClick={() => { haptic(6); setHwDone(hwDone === h.v ? undefined : h.v) }}
                className={'flex-1 rounded-xl py-1.5 text-[13px] font-semibold ring-1 transition ' + (hwDone === h.v
                  ? (h.v === 'done' ? 'bg-emerald-500 text-white ring-emerald-500' : h.v === 'partial' ? 'bg-amber-500 text-white ring-amber-500' : 'bg-red-500 text-white ring-red-500')
                  : 'bg-[var(--card)] ring-black/10 dark:ring-white/15')}>{h.label}</button>
            ))}
          </div>
        </div>
      )}
      <div>
        <input className="field" aria-label={`Hôm nay dạy gì (${name})`} placeholder="Hôm nay dạy gì" value={taught} onChange={(e) => setTaught(e.target.value)} />
        {!taught && recent.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {recent.map((r) => <button key={r} onClick={() => setTaught(r)} className="rounded-full bg-black/[.05] px-2.5 py-1 text-[12px] dark:bg-white/10">↻ {r}</button>)}
          </div>
        )}
      </div>
      <input className="field" aria-label={`Bài tập về nhà (${name})`} placeholder="Bài tập về nhà" value={hw} onChange={(e) => setHw(e.target.value)} />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Nhận xét nhanh ${name}`}>
        {QUICK_TAGS.map((t) => {
          const on = tags.includes(t)
          return <button key={t} aria-pressed={on} onClick={() => { haptic(6); setTags(on ? tags.filter((x) => x !== t) : [...tags, t]) }}
            className={'rounded-full px-3 py-1.5 text-[13px] font-medium ring-1 transition ' + (on ? 'bg-primary text-white ring-primary' : 'ring-black/10 dark:ring-white/15')}>{t}</button>
        })}
      </div>
      <input className="field" aria-label={`Ghi chú (${name})`} placeholder="Ghi chú thêm (điểm kiểm tra, điểm yếu…)" value={note} onChange={(e) => setNote(e.target.value)} />
      {dirty && <button className="btn btn-primary w-full" onClick={() => onSave({ taught, homework: hw, note, hwDone, tags })}>Lưu nhật ký {name}</button>}
    </div>
  )
}
