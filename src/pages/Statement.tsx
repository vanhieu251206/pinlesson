import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { BellRing, ChevronLeft, ChevronRight, Copy, ImageDown, LoaderCircle, Pencil, Plus, Wallet } from 'lucide-react'
import type { Charge, Payment } from '@/data/types'
import { useDB } from '@/data/store'
import { advanceOwed, countText, invoiceView, settledText, statement } from '@/lib/billing'
import { WD, addMonths, fmtMonth, monthOf, today, weekday } from '@/lib/date'
import { invoiceText, transferNote, vietQrUrl, bankName } from '@/lib/invoice'
import { invoicePng, shareOrDownload } from '@/lib/invoiceImage'
import { REMIND_LABEL, creditSessions, packageAmount, reminderText } from '@/lib/insights'
import { fmt } from '@/lib/money'
import { Avatar, Badge, Screen, Section, Segmented, copyText, haptic, useToast } from '@/components/ui'
import { PaymentSheet } from '@/components/PaymentSheet'
import { ChargeSheet } from '@/components/ChargeSheet'
import { SessionSheet } from '@/components/SessionSheet'

/** Phiếu học phí 1 nhà / 1 tháng: dòng phát sinh, nợ cũ, đã trả, QR, ảnh phiếu, tin nhắc */
export default function Statement() {
  const { fid, month = '' } = useParams()
  const db = useDB()
  const nav = useNavigate()
  const toast = useToast()
  const [paying, setPaying] = useState(false)
  const [editPay, setEditPay] = useState<Payment | null>(null)
  const [charging, setCharging] = useState(false)
  const [editCharge, setEditCharge] = useState<Charge | null>(null)
  const [openSession, setOpenSession] = useState<string | null>(null)
  const [msg, setMsg] = useState<'bill' | '0' | '1' | '2'>('bill')
  const [busy, setBusy] = useState(false)
  const fam = db.families.find((f) => f.id === fid)
  if (!fam || !/^\d{4}-\d{2}$/.test(month)) return <Navigate to="/billing" replace />
  const st = statement(db, fam, month)
  // buổi đã được tiền nhận phủ đủ (thu theo đợt): làm mờ ở đây, phiếu gửi phụ huynh không liệt kê lại
  const settled = invoiceView(fam, st).settled
  const paidSet = new Set(settled?.lines)
  // dòng của buổi có thật (không phải buổi dự kiến chưa sinh) thì chạm vào để sửa
  const sessionOf = (id?: string) => (id && db.sessions.some((s) => s.id === id) ? id : undefined)
  const lineClick = (l: (typeof st.lines)[number]) => l.chargeId ? () => setEditCharge(db.charges.find((c) => c.id === l.chargeId) || null) : sessionOf(l.sessionId) ? () => setOpenSession(l.sessionId!) : undefined
  const monthPays = db.payments.filter((p) => p.familyId === fam.id && p.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date))
  const kidIds = new Set(db.sessions.filter((s) => s.familyId === fam.id && s.date.startsWith(month) && s.status === 'done').flatMap((s) => s.attendees.filter((a) => a.present).map((a) => a.studentId)))
  const names = db.students.filter((s) => kidIds.has(s.id)).map((s) => s.name)
  const set = db.settings
  const isPkg = fam.billing === 'package'
  const isAdv = fam.billing === 'advance'
  const credit = isPkg ? creditSessions(db, fam) : 0
  // gói trả trước: số cần thu = gói mới (trừ phần còn dư); theo buổi: số còn nợ
  const ask = isPkg ? Math.max(0, packageAmount(db, fam) + st.closing) : isAdv ? advanceOwed(db, fam, st) : Math.max(0, st.closing)
  const qr = ask > 0 && set.bankBin && set.bankAcc ? vietQrUrl(set.bankBin, set.bankAcc, set.bankHolder, ask, transferNote(fam, month)) : null
  const askInfo = { amount: ask, pkg: isPkg ? { size: fam.packageSize || 8, amount: packageAmount(db, fam) } : undefined }
  const label = fmtMonth(month).toLowerCase()
  // không còn gì cần thu thì không có tin nhắc (tránh tin đòi 0đ)
  const kind = ask > 0 ? msg : 'bill'
  const text = kind === 'bill' ? invoiceText(fam, st, set, names, askInfo) : reminderText(Number(kind) as 0 | 1 | 2, fam, ask, isPkg ? `gói ${fam.packageSize || 8} buổi tiếp theo` : label)
  // phiếu tháng cũ còn nợ nhưng phụ huynh đã chuyển ở các tháng sau: dễ gửi lại phiếu đòi trùng
  const paidLater = month < monthOf(today()) && st.closing > 0 && !isPkg
    ? db.payments.filter((p) => p.familyId === fam.id && monthOf(p.date) > month).reduce((t, p) => t + p.amount, 0) : 0

  const sendImage = async () => {
    setBusy(true)
    try {
      const png = await invoicePng(fam, st, set, names, qr, askInfo)
      const r = await shareOrDownload(png, `hoc-phi-${month}.png`)
      if (r === 'downloaded') toast('Đã lưu ảnh phiếu, gửi qua Zalo nhé')
      if (r !== 'cancelled') haptic()
    } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }

  return (
    <Screen title="Phiếu học phí" back>
      <div className="flex items-center gap-2">
        <button aria-label="Tháng trước" className="btn btn-ghost !min-h-10 !px-2.5" onClick={() => nav(`/billing/${fam.id}/${addMonths(month, -1)}`, { replace: true })}><ChevronLeft className="h-5 w-5" /></button>
        <Link to={'/family/' + fam.id} className="flex flex-1 items-center justify-center gap-2">
          <Avatar name={fam.name} size={32} />
          <span className="text-left"><span className="block leading-tight font-semibold">{fam.name}</span><span className="block text-[13px] text-muted">{fmtMonth(month)}</span></span>
        </Link>
        <button aria-label="Tháng sau" className="btn btn-ghost !min-h-10 !px-2.5" onClick={() => nav(`/billing/${fam.id}/${addMonths(month, 1)}`, { replace: true })}><ChevronRight className="h-5 w-5" /></button>
      </div>

      <div className="card overflow-hidden !p-0" data-testid="statement">
        <div className="flex items-center border-b border-black/[.06] px-4 py-2.5 text-[12px] font-semibold tracking-wide text-muted uppercase dark:border-white/10">
          <span className="w-7">#</span><span className="flex-1">Buổi học</span><span>Thành tiền</span>
        </div>
        <ol className="divide-y divide-black/[.05] dark:divide-white/[.07]">
          {st.lines.map((l, i) => (
            <li key={i} className={'flex gap-2 px-4 py-2.5' + (paidSet.has(l) ? ' opacity-50' : '') + (lineClick(l) ? ' cursor-pointer active:bg-black/5' : '')} data-testid="bill-line"
              onClick={lineClick(l)}>
              <span className="w-5 shrink-0 pt-0.5 text-[13px] text-muted tabular">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] text-muted tabular">{WD[weekday(l.date)]}, {l.date.slice(8)}/{l.date.slice(5, 7)}{l.time && ` · ${l.time}`}</div>
                <div className={'text-[15px] font-medium ' + (l.status === 'cancelled' ? 'text-muted line-through decoration-1' : '')}>{l.label}</div>
                {(l.detail || l.note) && <div className="text-[12px] text-muted">{[l.detail, l.note].filter(Boolean).join(' · ')}</div>}
              </div>
              <div className="shrink-0 text-right">
                <div className={'text-[15px] font-semibold tabular ' + (l.status === 'cancelled' && !l.amount ? 'text-muted' : '')}>{fmt(l.amount)}</div>
                {l.chargeId && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted">Phát sinh <Pencil className="h-3 w-3" /></span>}
                {l.status && <span className={'text-[11px] font-semibold ' + (l.status === 'done' ? 'text-emerald-600' : l.status === 'planned' ? 'text-primary' : 'text-amber-600')}>
                  {l.status === 'done' ? '✓ Đã dạy' : l.status === 'planned' ? 'Dự kiến' : 'Nghỉ'}</span>}
                {paidSet.has(l) && <span className="block text-[11px] font-semibold text-emerald-600">Đã thu</span>}
              </div>
            </li>
          ))}
        </ol>
        <button className="flex w-full items-center gap-1.5 border-t border-black/[.05] px-4 py-2.5 text-[14px] font-semibold text-primary dark:border-white/[.07]" onClick={() => setCharging(true)}>
          <Plus className="h-4 w-4" /> Thêm khoản phát sinh
        </button>
        {!st.lines.length && <div className="p-4 py-6 text-center text-muted">{isAdv ? 'Tháng này chưa có buổi nào theo lịch' : 'Chưa có buổi nào được chốt trong tháng'}</div>}
        <div className="space-y-1.5 border-t border-dashed border-black/15 bg-black/[.02] p-4 text-[15px] dark:border-white/15 dark:bg-white/[.03]">
          <div className="flex font-semibold"><span className="flex-1">{isAdv ? 'Học phí dự kiến tháng này' : 'Cộng tháng này'}<span className="block text-[12px] font-normal text-muted">{countText(st.lines)}</span></span><span className="tabular">{fmt(st.charged)}</span></div>
          {st.opening !== 0 && <div className="flex text-muted"><span className="flex-1">{st.opening > 0 ? 'Nợ tháng trước' : isAdv ? 'Trừ tiền tháng trước thu dư' : 'Đã trả trước'}</span><span className="tabular">{st.opening > 0 ? '+' : '−'}{fmt(Math.abs(st.opening))}</span></div>}
          {st.refunds.map((r) => (
            <div key={r.sessionId} className="flex cursor-pointer pl-3 text-[13px] text-muted" data-testid="refund" onClick={() => setOpenSession(sessionOf(r.sessionId) ?? null)}><span className="flex-1">• Nghỉ {r.date.slice(8)}/{r.date.slice(5, 7)} · {r.label}</span><span className="tabular">−{fmt(-r.amount)}</span></div>
          ))}
          {st.paid > 0 && <div className="flex text-muted"><span className="flex-1">Đã nhận trong tháng</span><span className="tabular">−{fmt(st.paid)}</span></div>}
          {settled && <div className="pl-3 text-[13px] text-emerald-600" data-testid="settled">✓ Đã thu đủ {settledText(settled)}, phiếu gửi phụ huynh chỉ ghi các buổi còn lại</div>}
          {monthPays.map((p) => (
            <button key={p.id} data-testid="pay-row" className="flex w-full items-center gap-1.5 pl-3 text-left text-[13px] text-primary" onClick={() => setEditPay(p)}>
              <span className="flex-1">• {p.date.slice(8)}/{p.date.slice(5, 7)} · {p.method === 'bank' ? 'Chuyển khoản' : 'Tiền mặt'}</span>
              <span className="tabular">{fmt(p.amount)}</span><Pencil className="h-3.5 w-3.5" />
            </button>
          ))}
          <div className={'flex items-baseline pt-1 text-[20px] font-bold ' + (st.closing > 0 ? 'text-red-500' : 'text-emerald-600')}>
            <span className="flex-1 text-[16px]">{st.closing > 0 ? (isAdv && !ask ? 'Cộng vào tháng sau' : 'Cần thanh toán') : st.closing < 0 ? (isPkg ? 'Còn trong gói' : isAdv ? 'Trừ vào tháng sau' : 'Dư sang tháng sau') : 'Đã thanh toán đủ'}</span>
            <span data-testid="closing" className="tabular">{fmt(Math.abs(st.closing))}</span>
          </div>
          {isPkg && <div className="text-[13px] text-muted">Hiện tại còn {credit} buổi đã đóng · gói mới {fmt(packageAmount(db, fam))}</div>}
        </div>
      </div>

      {paidLater > 0 && (
        <div className="card border border-amber-300 bg-amber-50 text-[14px] text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" data-testid="paid-later">
          Phụ huynh đã chuyển <b>{fmt(paidLater)}</b> ở các tháng sau (tiền ghi theo ngày nhận). Xem số dư hiện tại ở phiếu tháng mới nhất trước khi gửi lại phiếu này, tránh đòi trùng.
        </div>
      )}
      {qr && (
        <div className="card text-center">
          <img src={qr} alt="Mã VietQR" className="mx-auto w-60 max-w-full rounded-xl bg-white" />
          <div className="mt-1 text-[13px] text-muted">{bankName(set.bankBin)} · {set.bankAcc} · {set.bankHolder}</div>
          <div className="text-[13px]">Số tiền <b>{fmt(ask)}</b> · nội dung <b>{transferNote(fam, month)}</b></div>
        </div>
      )}
      {ask > 0 && !set.bankAcc && <Link to="/settings" className="card block text-center text-[14px] font-semibold text-primary">+ Thêm số tài khoản để phiếu có mã QR</Link>}

      <button className="btn btn-primary w-full !min-h-14" disabled={busy} onClick={sendImage}>
        {busy ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <ImageDown className="h-5 w-5" />} {qr ? 'Gửi ảnh phiếu (kèm QR)' : 'Gửi ảnh phiếu'}
      </button>

      <Section title="Tin nhắn cho phụ huynh">
        {ask > 0 && <Segmented label="Loại tin" value={kind} onChange={setMsg} options={[{ v: 'bill', label: 'Phiếu' }, ...REMIND_LABEL.map((l, i) => ({ v: String(i) as '0', label: l }))]} />}
        {kind !== 'bill' && <p className="mt-2 px-1 text-[13px] text-muted"><BellRing className="mr-1 inline h-3.5 w-3.5" />Nhắn riêng, lời nhẹ trước. Chỉ dùng mức "Chốt lịch" khi đã nhắc 2 lần.</p>}
        <div className="card mt-2">
          <pre className="font-[inherit] text-[14px] leading-relaxed whitespace-pre-wrap" data-testid="invoice-text">{text}</pre>
        </div>
        <button className="btn btn-soft mt-2 w-full" onClick={() => copyText(text, toast)}><Copy className="h-4 w-4" /> Chép tin nhắn</button>
      </Section>

      <button className="btn btn-success w-full" onClick={() => setPaying(true)}><Wallet className="h-5 w-5" /> Ghi nhận phụ huynh đã trả</button>
      {st.closing <= 0 && !isPkg && st.lines.length > 0 && <div className="text-center"><Badge tone="green">Tháng này đã thu đủ</Badge></div>}
      <PaymentSheet fam={fam} opened={paying} onClose={() => setPaying(false)} suggest={ask} />
      <PaymentSheet fam={fam} opened={!!editPay} edit={editPay} onClose={() => setEditPay(null)} />
      <ChargeSheet fam={fam} opened={charging} onClose={() => setCharging(false)} date={month === monthOf(today()) ? undefined : month + '-01'} />
      <ChargeSheet fam={fam} opened={!!editCharge} edit={editCharge} onClose={() => setEditCharge(null)} />
      <SessionSheet id={openSession} onClose={() => setOpenSession(null)} />
    </Screen>
  )
}
