import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDB } from '@/data/store'
import { monthLines } from '@/lib/billing'
import { cancelRates, monthSeries, type MonthStat } from '@/lib/insights'
import { addDays, fmtMonth, monthOf, today } from '@/lib/date'
import { fmt, short } from '@/lib/money'
import { Avatar, Money, Screen, Section } from '@/components/ui'

/** Biểu đồ cột 1 dãy: thu nhập theo tháng. Chạm cột → tooltip; tháng đang chọn đậm màu */
function EarnChart({ data, sel, onSel }: { data: MonthStat[]; sel: number; onSel: (i: number) => void }) {
  const max = Math.max(1, ...data.map((d) => d.earned))
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p })()
  const H = 150
  return (
    <div className="relative" role="img" aria-label="Biểu đồ thu nhập 6 tháng gần nhất">
      <div className="absolute inset-x-0 top-0 flex h-[150px] flex-col justify-between" aria-hidden>
        {[nice, nice / 2, 0].map((v) => (
          <div key={v} className="flex items-center gap-2 text-[11px] text-muted"><span className="h-px flex-1 bg-black/[.07] dark:bg-white/10" /><span className="w-9 text-right tabular">{short(v)}</span></div>
        ))}
      </div>
      <div className="relative flex h-[150px] items-end gap-[2px] pr-11">
        {data.map((d, i) => {
          const h = Math.max(d.earned ? 4 : 0, (d.earned / nice) * H)
          return (
            <button key={d.month} onClick={() => onSel(i)} aria-label={`${fmtMonth(d.month)}: ${fmt(d.earned)}`}
              className="group relative flex h-full flex-1 items-end justify-center px-1.5">
              <span className={'w-full max-w-10 rounded-t-[4px] transition-colors ' + (i === sel ? 'bg-primary' : 'bg-primary/35 group-hover:bg-primary/60 dark:bg-primary/45')} style={{ height: h }} />
            </button>
          )
        })}
      </div>
      <div className="flex gap-[2px] pr-11">
        {data.map((d, i) => <span key={d.month} className={'flex-1 pt-1.5 text-center text-[12px] ' + (i === sel ? 'font-semibold' : 'text-muted')}>T{Number(d.month.slice(5))}</span>)}
      </div>
    </div>
  )
}

export default function Stats() {
  const db = useDB()
  const nav = useNavigate()
  const t = today()
  const series = monthSeries(db, monthOf(t), 6)
  const [sel, setSel] = useState(series.length - 1)
  const cur = series[sel]
  const perHour = cur.minutes ? Math.round(cur.earned / (cur.minutes / 60) / 1000) * 1000 : 0
  const byFam = db.families
    .map((f) => ({ f, v: monthLines(db, f, cur.month).reduce((a, l) => a + l.amount, 0) }))
    .filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
  const topV = byFam[0]?.v || 1
  const rates = cancelRates(db, addDays(t, -90), t)

  return (
    <Screen title="Thống kê" back>
      <div className="card">
        <div className="text-[13px] text-muted">Thu nhập {fmtMonth(cur.month).toLowerCase()}</div>
        <div className="text-[30px] leading-tight font-bold"><Money value={cur.earned} /></div>
        <div className="mt-3 mb-4 grid grid-cols-3 gap-2 text-[12px]">
          <div className="rounded-2xl bg-black/[.04] p-2.5 dark:bg-white/5"><div className="text-muted">Buổi dạy</div><b className="text-[17px]">{cur.sessions}</b></div>
          <div className="rounded-2xl bg-black/[.04] p-2.5 dark:bg-white/5"><div className="text-muted">Giờ dạy</div><b className="text-[17px]">{(Math.round(cur.minutes / 6) / 10).toLocaleString('vi-VN')}</b></div>
          <div className="rounded-2xl bg-black/[.04] p-2.5 dark:bg-white/5"><div className="text-muted">Trung bình/giờ</div><b className="text-[17px]">{perHour ? short(perHour) : '—'}</b></div>
        </div>
        <EarnChart data={series} sel={sel} onSel={setSel} />
        <p className="mt-2 text-center text-[12px] text-muted">Chạm vào cột để xem từng tháng</p>
      </div>

      <Section title="Theo tháng">
        <div className="list text-[14px]">
          <div className="grid grid-cols-[1fr_1fr_1fr_.6fr] gap-2 px-3.5 py-2 text-[12px] text-muted"><span>Tháng</span><span className="text-right">Phát sinh</span><span className="text-right">Đã thu</span><span className="text-right">Buổi</span></div>
          {[...series].reverse().map((d) => (
            <button key={d.month} onClick={() => setSel(series.indexOf(d))} className={'grid w-full grid-cols-[1fr_1fr_1fr_.6fr] gap-2 px-3.5 py-2.5 text-left tabular ' + (d === cur ? 'bg-primary/[.06] font-semibold' : '')}>
              <span>T{Number(d.month.slice(5))}/{d.month.slice(2, 4)}</span><span className="text-right">{short(d.earned)}</span><span className="text-right">{short(d.collected)}</span><span className="text-right">{d.sessions}</span>
            </button>
          ))}
        </div>
      </Section>

      {byFam.length > 0 && (
        <Section title={`Theo nhà · ${fmtMonth(cur.month).toLowerCase()}`}>
          <div className="list">
            {byFam.map(({ f, v }) => (
              <button key={f.id} onClick={() => nav('/family/' + f.id)} className="flex w-full items-center gap-3 p-3.5 text-left">
                <Avatar name={f.name} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between text-[15px]"><b>{f.name}</b><span className="tabular">{fmt(v)}</span></span>
                  <span className="mt-1.5 block h-1.5 rounded-full bg-black/[.06] dark:bg-white/10"><span className="block h-full rounded-full bg-primary" style={{ width: `${(v / topV) * 100}%` }} /></span>
                </span>
              </button>
            ))}
          </div>
        </Section>
      )}

      {rates.length > 0 && (
        <Section title="Tỷ lệ nghỉ · 90 ngày qua">
          <div className="list">
            {rates.map((r) => {
              const pct = Math.round((r.cancelled / r.total) * 100)
              return (
                <div key={r.fam.id} className="flex items-center gap-3 p-3.5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{r.fam.name}</span>
                    <span className="block text-[13px] text-muted">{r.cancelled}/{r.total} buổi nghỉ{r.late ? ` · ${r.late} lần đột xuất` : ''}{r.lost > 0 ? ` · hụt ${short(r.lost)}` : ''}</span>
                  </span>
                  <span className={'text-[17px] font-bold tabular ' + (pct >= 25 ? 'text-red-500' : pct >= 10 ? 'text-amber-600' : 'text-emerald-600')}>{pct}%</span>
                </div>
              )
            })}
          </div>
          <p className="mt-2 px-1 text-[12px] text-muted">Nhà nghỉ nhiều (≥ 25%) nên nói lại thỏa thuận nghỉ, hoặc chuyển sang đóng trước theo gói.</p>
        </Section>
      )}
    </Screen>
  )
}
