import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Receipt } from 'lucide-react'
import { useDB } from '@/data/store'
import { monthSummary, monthsOwing, statement } from '@/lib/billing'
import { creditSessions, dueOf } from '@/lib/insights'
import { addMonths, fmtDur, fmtMonth, monthOf, today } from '@/lib/date'
import { fmt, short } from '@/lib/money'
import { Avatar, Badge, Empty, LinkBtn, Money, Screen, Section } from '@/components/ui'

export default function Billing() {
  const db = useDB()
  const nav = useNavigate()
  const { fid } = useParams()
  const t = today()
  const [month, setMonth] = useState(monthOf(t))
  const sum = monthSummary(db, month)
  const rows = db.families
    .map((f) => ({ f, st: statement(db, f, month), owingM: monthsOwing(db, f), due: month === monthOf(t) ? dueOf(db, f, t) : null }))
    .filter((r) => r.st.lines.length || r.st.opening || r.st.paid)
  const unpaid = rows.filter((r) => r.st.closing > 0).sort((a, b) => b.st.closing - a.st.closing)
  const paid = rows.filter((r) => r.st.closing <= 0)
  const pct = sum.earned ? Math.min(100, Math.round((Math.min(sum.collected, sum.earned) / sum.earned) * 100)) : 0

  const Row = ({ r }: { r: typeof rows[number] }) => (
    <button onClick={() => nav(`/billing/${r.f.id}/${month}`)} aria-current={fid === r.f.id || undefined} className={'flex w-full items-center gap-3 p-3.5 text-left active:bg-black/[.03] ' + (fid === r.f.id ? '!bg-primary/[.07]' : '')}>
      <Avatar name={r.f.name} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{r.f.name}</span>
        <span className="block truncate text-[13px] text-muted">
          {r.f.billing === 'package' ? `Gói · còn ${creditSessions(db, r.f)} buổi` : `Tháng này ${short(r.st.charged)}`}
          {r.st.opening > 0 && ` · nợ cũ ${short(r.st.opening)}`}{r.st.paid > 0 && ` · đã nhận ${short(r.st.paid)}`}
        </span>
        {(r.owingM > 1 || r.due) && <span className="mt-1 flex gap-1">
          {r.owingM > 1 && <Badge tone="red">Nợ {r.owingM} tháng</Badge>}
          {r.due && <Badge tone={r.due.level === 'late' ? 'red' : r.due.level === 'due' ? 'amber' : 'blue'}>{r.due.why}</Badge>}
        </span>}
      </span>
      {r.st.closing > 0 ? <b className="text-red-500 tabular">{fmt(r.st.closing)}</b>
        : <Badge tone="green">{r.st.closing < 0 ? `Dư ${short(-r.st.closing)}` : 'Đã đủ'}</Badge>}
      <ChevronRight className="h-4 w-4 text-muted" />
    </button>
  )

  return (
    <Screen title="Học phí" right={<LinkBtn onClick={() => nav('/stats')}>Thống kê</LinkBtn>}>
      <div className="flex items-center justify-between">
        <button aria-label="Tháng trước" className="btn btn-ghost !min-h-10 !px-2.5" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="h-5 w-5" /></button>
        <button className="font-semibold" onClick={() => setMonth(monthOf(t))}>{fmtMonth(month)}</button>
        <button aria-label="Tháng sau" className="btn btn-ghost !min-h-10 !px-2.5" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="h-5 w-5" /></button>
      </div>
      <div className="hero rounded-[24px] p-5 text-white">
        <div className="text-[13px] text-white/80">Học phí phát sinh</div>
        <div className="text-[32px] leading-tight font-bold"><Money value={sum.earned} /></div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-white transition-all" style={{ width: `${pct}%` }} /></div>
        <div className="mt-1.5 flex justify-between text-[13px] text-white/85"><span>Đã thu {fmt(sum.collected)}</span><span>{sum.sessions} buổi · {fmtDur(sum.minutes || 0) || '0'}</span></div>
        <div className="mt-2 text-[13px]">Tổng còn phải thu (mọi tháng): <b>{fmt(sum.outstanding)}</b></div>
      </div>
      {!rows.length && <Empty icon={<Receipt />} text="Tháng này chưa có buổi nào được chốt." />}
      {unpaid.length > 0 && <Section title={`Chưa thu · ${unpaid.length}`}><div className="list">{unpaid.map((r) => <Row key={r.f.id} r={r} />)}</div></Section>}
      {paid.length > 0 && <Section title={`Đã thu đủ · ${paid.length}`}><div className="list">{paid.map((r) => <Row key={r.f.id} r={r} />)}</div></Section>}
    </Screen>
  )
}
