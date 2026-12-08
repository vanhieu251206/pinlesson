import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Copy } from 'lucide-react'
import { useDB } from '@/data/store'
import { monthReport, reportText } from '@/lib/insights'
import { addMonths, fmtMonth } from '@/lib/date'
import { Badge, Screen, Section, copyText, useToast } from '@/components/ui'

/** Báo cáo tháng của 1 bé: số buổi, bài tập, nội dung, nhận xét → tin nhắn gửi phụ huynh */
export default function Report() {
  const { sid, month = '' } = useParams()
  const db = useDB()
  const nav = useNavigate()
  const toast = useToast()
  const st = db.students.find((s) => s.id === sid)
  const fam = st && db.families.find((f) => f.id === st.familyId)
  if (!st || !fam || !/^\d{4}-\d{2}$/.test(month)) return <Navigate to="/families" replace />
  const sibs = db.students.filter((s) => s.familyId === fam.id && s.status !== 'stopped')
  const r = monthReport(db, st, month)
  const text = reportText(db, fam, st, month)
  const go = (id: string, m: string) => nav(`/report/${id}/${m}`, { replace: true })

  return (
    <Screen title={`Báo cáo · ${st.name}`} back>
      {sibs.length > 1 && (
        <div className="flex gap-2">
          {sibs.map((k) => <button key={k.id} aria-pressed={k.id === st.id} onClick={() => go(k.id, month)} className={'chip ' + (k.id === st.id ? 'chip-on' : '')}>{k.name}</button>)}
        </div>
      )}
      <div className="flex items-center justify-between">
        <button aria-label="Tháng trước" className="btn btn-ghost !min-h-10 !px-2.5" onClick={() => go(st.id, addMonths(month, -1))}><ChevronLeft className="h-5 w-5" /></button>
        <div className="text-center"><div className="font-semibold">{fmtMonth(month)}</div><div className="text-[13px] text-muted">{[st.grade, st.subject].filter(Boolean).join(' · ')}</div></div>
        <button aria-label="Tháng sau" className="btn btn-ghost !min-h-10 !px-2.5" onClick={() => go(st.id, addMonths(month, 1))}><ChevronRight className="h-5 w-5" /></button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          ['Buổi học', String(r.attended), r.absent ? `nghỉ ${r.absent}` : 'không nghỉ'],
          ['Làm BTVN', r.hwTotal ? `${r.hwDone}/${r.hwTotal}` : '—', r.hwTotal ? `${Math.round((r.hwDone / r.hwTotal) * 100)}% làm đủ` : 'chưa ghi'],
          ['Giờ học', (Math.round(r.minutes / 6) / 10).toLocaleString('vi-VN'), 'tiếng'],
        ].map(([a, b, c]) => (
          <div key={a} className="card !p-3 text-center"><div className="text-[12px] text-muted">{a}</div><div className="text-[22px] font-bold tabular">{b}</div><div className="text-[11px] text-muted">{c}</div></div>
        ))}
      </div>

      {r.tags.length > 0 && (
        <Section title="Nhận xét trong tháng">
          <div className="flex flex-wrap gap-1.5">
            {r.tags.map(([t, n]) => <Badge key={t} tone={['Tiến bộ', 'Làm bài tốt', 'Tập trung'].includes(t) ? 'green' : 'amber'}>{t} × {n}</Badge>)}
          </div>
        </Section>
      )}
      {r.topics.length > 0 && (
        <Section title="Nội dung đã học">
          <div className="list">{r.topics.map((t, i) => <div key={t} className="flex gap-3 p-3 text-[15px]"><span className="text-muted tabular">{i + 1}.</span>{t}</div>)}</div>
        </Section>
      )}
      {!r.attended && <p className="card text-center text-muted">Tháng này {st.name} chưa có buổi nào được chốt.</p>}

      <Section title="Tin nhắn gửi phụ huynh">
        <div className="card"><pre className="font-[inherit] text-[14px] leading-relaxed whitespace-pre-wrap" data-testid="report-text">{text}</pre></div>
        <button className="btn btn-primary mt-2 w-full" onClick={() => copyText(text, toast)}><Copy className="h-4 w-4" /> Chép tin nhắn</button>
        <p className="mt-2 px-1 text-[12px] text-muted">Mẹo: ghi nhanh nhận xét ở tab Nhật ký mỗi buổi, cuối tháng báo cáo tự đầy đủ.</p>
      </Section>
    </Screen>
  )
}
