import { useEffect, useState } from 'react'
import { Download, LoaderCircle, MapPin } from 'lucide-react'
import type { DB } from '@/data/types'
import { getDB } from '@/data/store'
import { supabase } from '@/lib/supabaseClient'
import { type RRaw, type RTutor, research, toCSV } from '@/lib/research'
import { fmt, short } from '@/lib/money'
import { Section } from '@/components/ui'

/** Tab Nghiên cứu: số liệu tổng hợp, đã bỏ thông tin nhận diện (hàm SQL admin_research) */
export function Research() {
  const [raw, setRaw] = useState<RRaw | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (import.meta.env.DEV && location.search.includes('demo')) { setRaw(demo()); return }
    supabase.rpc('admin_research').then(({ data, error }) => {
      if (error) setErr(/admin_research/.test(error.message) && /not find|does not exist/i.test(error.message) ? 'missing' : error.message)
      else setRaw(data as RRaw)
    })
  }, [])
  if (err === 'missing') return <div className="card text-[14px]">Chưa có hàm <b>admin_research</b> trên Supabase. Chạy file <code>supabase/research.sql</code> trong SQL Editor rồi tải lại trang.</div>
  if (err) return <div className="card text-[14px] text-red-600">Lỗi tải số liệu: {err}</div>
  if (!raw) return <div className="flex justify-center py-16"><LoaderCircle className="h-7 w-7 animate-spin text-primary" /></div>

  const r = research(raw)
  const t = r.totals
  return (
    <div className="space-y-5">
      <p className="rounded-2xl bg-primary/[.06] p-3 text-[13px] text-muted">Số liệu tổng hợp từ {t.tutors} gia sư, đã bỏ tên, số điện thoại, địa chỉ, email. Dữ liệu buổi học tối đa 6 tháng gần nhất. Ít gia sư thì số liệu chưa đại diện được.</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Gia sư" value={t.tutors} /><Tile label="Nhà học sinh" value={t.families} /><Tile label="Học sinh" value={t.students} />
        <Tile label="Khung lịch/tuần" value={t.slots} /><Tile label="Buổi đã qua" value={t.sessions} />
      </div>

      <Section title="Thị trường gia sư (dùng cho tìm lớp)">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Học phí/buổi (trung vị)" value={short(r.market.feeMedian)} note={`trung bình ${short(r.market.feeAvg)}`} />
          <Tile label="Thu nhập mỗi giờ dạy" value={short(r.market.hourly)} note="các buổi đã dạy" />
          <Tile label="Nhà có từ 2 con" value={r.market.multiKid + '%'} note="trên số nhà" />
          <Tile label="Khung học chung 2+ bé" value={r.market.together + '%'} note="trên số khung lịch" />
        </div>
        <div className="card mt-3 !p-0">
          <div className="flex items-center px-4 pt-3"><span className="flex-1 text-[14px] font-semibold">Học phí/buổi theo lớp × môn</span>
            <CsvBtn name="hoc-phi-theo-lop-mon" rows={r.market.feeTable.map((x) => ({ lop: x.grade, mon: x.subject, hoc_sinh: x.students, gia_su: x.tutors, trung_vi: x.median, trung_binh: x.avg, thap_nhat: x.min, cao_nhat: x.max }))} /></div>
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr className="text-left text-[12px] text-muted">{['Lớp', 'Môn', 'HS', 'GS', 'Trung vị', 'Khoảng'].map((h, i) => <th key={h} className={'p-3 font-medium ' + (i > 1 ? 'text-right' : '')}>{h}</th>)}</tr></thead>
              <tbody>
                {r.market.feeTable.map((x) => (
                  <tr key={x.grade + x.subject} className="border-t border-black/[.06] dark:border-white/10">
                    <td className="p-3">{x.grade}</td><td className="p-3">{x.subject}</td>
                    <td className="p-3 text-right tabular">{x.students}</td><td className="p-3 text-right tabular">{x.tutors}</td>
                    <td className="p-3 text-right font-semibold tabular">{short(x.median)}</td>
                    <td className="p-3 text-right text-muted tabular whitespace-nowrap">{x.min === x.max ? short(x.min) : `${short(x.min)}–${short(x.max)}`}</td>
                  </tr>
                ))}
                {!r.market.feeTable.length && <tr><td colSpan={6} className="p-3 text-center text-muted">Chưa có dữ liệu</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      <Section title="Lịch dạy">
        <div className="card"><div className="mb-2 text-[14px] font-semibold">Khung giờ học trong tuần</div><Heat heat={r.schedule.heat} /></div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="card"><div className="mb-2 text-[14px] font-semibold">Thời lượng một buổi</div><Bars items={r.schedule.durations.map((d) => ({ label: d.minutes % 60 ? `${Math.floor(d.minutes / 60)}h${d.minutes % 60}` : `${d.minutes / 60} tiếng`, n: d.n }))} unit="khung" /></div>
          <div className="card"><div className="mb-2 text-[14px] font-semibold">Số buổi mỗi tuần của một nhà</div><Bars items={r.schedule.perWeek.map((d) => ({ label: `${d.k} buổi/tuần`, n: d.n }))} unit="nhà" /></div>
        </div>
      </Section>

      <Section title="Cách gia sư làm việc">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="card"><div className="mb-2 text-[14px] font-semibold">Cách thu học phí</div><Bars items={r.behavior.billing} unit="nhà" /></div>
          <div className="card space-y-1">
            <div className="text-[14px] font-semibold">Nghỉ học</div>
            <div className="text-[28px] font-bold tabular">{r.behavior.cancelRate}%<span className="ml-2 text-[13px] font-normal text-muted">số buổi bị nghỉ</span></div>
            <Bars items={r.behavior.reasons} unit="buổi" />
            <p className="pt-1 text-[13px] text-muted">Nợ dạy bù phát sinh {r.behavior.owed} buổi · đã dạy bù {r.behavior.madeUp} buổi</p>
          </div>
          <div className="card"><div className="mb-2 text-[14px] font-semibold">Báo nghỉ trước tối thiểu</div><Bars items={r.behavior.notice} unit="nhà" /></div>
          <div className="card"><div className="mb-2 text-[14px] font-semibold">Nghỉ đột xuất thu bao nhiêu</div><Bars items={r.behavior.late} unit="nhà" /></div>
        </div>
      </Section>

      <Section title="Tính năng được dùng (% gia sư)">
        <div className="card space-y-2">
          {r.features.map((f) => (
            <div key={f.label} className="flex items-center gap-3 text-[14px]">
              <span className="w-44 shrink-0 md:w-56">{f.label}</span>
              <div className="h-4 flex-1"><div className="h-4 rounded-r bg-primary" style={{ width: f.pct + '%', minWidth: f.n ? 3 : 0 }} /></div>
              <span className="w-16 shrink-0 text-right tabular"><b>{f.pct}%</b> <span className="text-muted">{f.n}</span></span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Tiền qua app">
        <div className="card !p-0">
          <div className="flex items-center px-4 pt-3"><span className="flex-1 text-[14px] text-muted">Mỗi gia sư có trung vị <b className="text-current">{r.money.famsPerTutor}</b> nhà học sinh</span>
            <CsvBtn name="tien-theo-thang" rows={r.money.months.map((m) => ({ thang: m.month, hoc_phi_phat_sinh: m.earned, da_thu: m.paid, so_gia_su: m.tutors, thu_nhap_trung_vi: m.medianIncome }))} /></div>
          <table className="w-full text-[14px]">
            <thead><tr className="text-left text-[12px] text-muted">{['Tháng', 'Phát sinh', 'Đã thu', 'Thu nhập trung vị/GS'].map((h, i) => <th key={h} className={'p-3 font-medium ' + (i ? 'text-right' : '')}>{h}</th>)}</tr></thead>
            <tbody>
              {r.money.months.map((m) => (
                <tr key={m.month} className="border-t border-black/[.06] dark:border-white/10">
                  <td className="p-3">{m.month.slice(5)}/{m.month.slice(0, 4)}</td>
                  <td className="p-3 text-right tabular">{fmt(m.earned)}</td><td className="p-3 text-right tabular">{fmt(m.paid)}</td>
                  <td className="p-3 text-right font-semibold tabular">{fmt(m.medianIncome)}</td>
                </tr>
              ))}
              {!r.money.months.length && <tr><td colSpan={4} className="p-3 text-center text-muted">Chưa có dữ liệu</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Khu vực (ô ~2km, chỉ hiện ô có từ 3 gia sư)">
        <div className="list">
          {r.cells.map((c) => (
            <a key={c.lat + ',' + c.lng} href={`https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 p-3.5">
              <MapPin className="h-5 w-5 text-primary" /><span className="flex-1 tabular">{c.lat}, {c.lng}</span>
              <span className="text-[14px] tabular"><b>{c.families}</b> nhà · {c.tutors} gia sư</span>
            </a>
          ))}
          {!r.cells.length && <div className="p-4 text-center text-[14px] text-muted">Chưa có khu nào đủ 3 gia sư. Số liệu khu vực sẽ hiện khi có nhiều người dùng hơn.</div>}
        </div>
      </Section>
    </div>
  )
}

function Tile({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return <div className="card"><div className="text-[13px] text-muted">{label}</div><div className="mt-1 text-[24px] leading-none font-bold tabular">{value}</div>{note && <div className="mt-1.5 text-[12px] text-muted">{note}</div>}</div>
}

/** Thanh ngang 1 màu, số ở đầu thanh */
function Bars({ items, unit }: { items: { label: string; n: number }[]; unit: string }) {
  const max = Math.max(1, ...items.map((x) => x.n))
  if (!items.length) return <div className="text-[13px] text-muted">Chưa có dữ liệu</div>
  return (
    <div className="space-y-1.5">
      {items.map((x) => (
        <div key={x.label} className="flex items-center gap-2 text-[13px]" title={`${x.label}: ${x.n} ${unit}`}>
          <span className="w-40 shrink-0 truncate" title={x.label}>{x.label}</span>
          <div className="h-3.5 flex-1"><div className="h-3.5 rounded-r bg-primary" style={{ width: (x.n / max) * 100 + '%', minWidth: 3 }} /></div>
          <span className="w-8 shrink-0 text-right font-semibold tabular">{x.n}</span>
        </div>
      ))}
    </div>
  )
}

/** Bản đồ nhiệt thứ × giờ: 1 màu, đậm dần theo số khung lịch */
function Heat({ heat }: { heat: number[][] }) {
  const rows = [1, 2, 3, 4, 5, 6, 0], WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
  const used = heat.flatMap((r) => r.map((n, h) => (n ? h : -1))).filter((h) => h >= 0)
  const from = Math.min(7, ...used), to = Math.max(21, ...used)
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const max = Math.max(1, ...heat.flat())
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-[2px] text-[11px]">
        <thead><tr><th />{hours.map((h) => <th key={h} className="w-7 font-normal text-muted tabular">{h}h</th>)}</tr></thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d}>
              <td className="pr-1 text-muted">{WD[d]}</td>
              {hours.map((h) => {
                const n = heat[d][h]
                return <td key={h} title={`${WD[d]} ${h}h: ${n} khung lịch`} className="h-7 w-7 rounded-[4px] text-center text-[10px] font-semibold tabular"
                  style={{ background: n ? `rgb(79 70 229 / ${0.15 + 0.85 * (n / max)})` : 'rgb(127 127 127 / .08)', color: n / max > 0.5 ? '#fff' : undefined }}>{n || ''}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CsvBtn({ name, rows }: { name: string; rows: Record<string, string | number>[] }) {
  if (!rows.length) return null
  return (
    <button className="btn btn-ghost btn-sm" onClick={() => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }))
      a.download = `pinlesson-${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    }}><Download className="h-4 w-4" /> CSV</button>
  )
}

/* ---------- dữ liệu giả để xem giao diện (chỉ bản dev, URL có ?demo): lấy dữ liệu trên máy, nhân bản thành vài gia sư ---------- */
function fromLocal(d: DB, feeK = 1): RTutor {
  return {
    bank: !!d.settings.bankAcc,
    families: d.families.map((f) => ({ id: f.id, billing: f.billing, archived: !!f.archived, located: f.lat != null, notice: f.policy.noticeHours, late: f.policy.lateChargePct, makeup: f.policy.makeupOnNotice })),
    students: d.students.map((s) => ({ fid: s.familyId, grade: s.grade, subject: s.subject, fee: Math.round((s.fee * feeK) / 10000) * 10000, status: s.status })),
    slots: d.slots.map((s) => ({ fid: s.familyId, weekday: s.weekday, start: s.start, minutes: s.minutes, members: s.members.length, active: !s.until })),
    sessions: d.sessions.map((s) => ({ fid: s.familyId, date: s.date, start: s.start, minutes: s.minutes, kind: s.kind, status: s.status, reason: s.cancelReason, owes: s.owesMakeup, cancelFee: s.cancelFee, checkin: s.checkIn?.method,
      att: s.attendees.map((a) => ({ present: a.present, fee: Math.round((a.fee * feeK) / 10000) * 10000, absentFee: a.absentFee, log: !!(a.taught || a.homework), hw: a.hwDone, tags: a.tags?.length ?? 0 })) })),
    payments: d.payments.map((p) => ({ fid: p.familyId, date: p.date, amount: p.amount, method: p.method })),
  }
}
function demo(): RRaw {
  const d = getDB()
  return { tutors: [fromLocal(d), fromLocal(d, 1.2), fromLocal(d, 0.85)], cells: [{ lat: 21.02, lng: 105.8, families: 9, tutors: 3 }] }
}
