import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { Archive, CalendarPlus, ChevronRight, FileText, MapPin, MessageCircle, Pencil, Phone, Plus, Receipt, ShoppingBag, Trash2, Wallet } from 'lucide-react'
import type { Payment, Slot } from '@/data/types'
import { useDB } from '@/data/store'
import { archiveFamily, deleteFamily, endSlot, waiveMakeup, withUndo } from '@/data/actions'
import { balance, makeupOwed, monthsOwing } from '@/lib/billing'
import { creditSessions, packageAmount } from '@/lib/insights'
import { WD_LONG, addMinutes, fmtDay, fmtDur, monthOf, today } from '@/lib/date'
import { fmt } from '@/lib/money'
import { Avatar, Badge, LinkBtn, Screen, Section, useConfirm, useToast } from '@/components/ui'
import { SlotSheet } from '@/components/SlotSheet'
import { AddSessionSheet, SessionRow } from '@/components/SessionRow'
import { SessionSheet } from '@/components/SessionSheet'
import { PaymentSheet } from '@/components/PaymentSheet'
import { ChargeSheet } from '@/components/ChargeSheet'

const BILL_LABEL = { advance: 'Thu trước đầu tháng', per_session: 'Theo buổi', package: 'Gói trả trước', monthly: 'Trọn tháng' } as const

export default function FamilyPage() {
  const { fid } = useParams()
  const db = useDB()
  const nav = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [slotEdit, setSlotEdit] = useState<{ slot?: Slot } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState<null | 'makeup' | 'extra'>(null)
  const [paying, setPaying] = useState(false)
  const [editPay, setEditPay] = useState<Payment | null>(null)
  const [charging, setCharging] = useState(false)
  const [allHist, setAllHist] = useState(false)
  const fam = db.families.find((f) => f.id === fid)
  if (!fam) return <Navigate to="/families" replace />

  const m = monthOf(today())
  const kids = db.students.filter((s) => s.familyId === fam.id)
  const slots = db.slots.filter((s) => s.familyId === fam.id && (!s.until || s.until > today())).sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7))
  const bal = balance(db, fam)
  const owingM = monthsOwing(db, fam)
  const mk = makeupOwed(db, fam.id)
  const credit = fam.billing === 'package' ? creditSessions(db, fam) : 0
  const hist = db.sessions.filter((s) => s.familyId === fam.id && (s.date <= today() || s.status !== 'planned'))
    .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start))
  const pays = db.payments.filter((p) => p.familyId === fam.id).sort((a, b) => b.date.localeCompare(a.date))
  const nameOf = (id: string) => kids.find((k) => k.id === id)?.name || '?'
  const phone = fam.phone?.replace(/\D/g, '')

  return (
    <Screen title={fam.name} back="/families" right={<button aria-label="Sửa" className="rounded-full p-2 text-primary active:bg-primary/10" onClick={() => nav(`/family/${fam.id}/edit`)}><Pencil className="h-5 w-5" /></button>}>
      <div className="card flex items-center gap-3">
        <Avatar name={fam.name} size={52} />
        <div className="min-w-0 flex-1 text-[14px]">
          <div className="font-semibold">{fam.parentName ? 'Phụ huynh: ' + fam.parentName : 'Phụ huynh'}{fam.archived && <> · <Badge>Đã ngưng dạy</Badge></>}</div>
          {fam.address && <div className="truncate text-muted">{fam.address}</div>}
          <div className={'mt-0.5 flex items-center gap-1 text-[12px] ' + (fam.lat != null ? 'text-primary' : 'text-muted')}>
            <MapPin className="h-3.5 w-3.5" />{fam.lat != null ? 'Đã lưu vị trí nhà' : 'Chưa lưu vị trí'} · {BILL_LABEL[fam.billing]}
          </div>
        </div>
        {phone && <>
          <a href={`https://zalo.me/${phone}`} target="_blank" rel="noreferrer" aria-label="Nhắn Zalo" className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></a>
          <a href={'tel:' + phone} aria-label="Gọi" className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600"><Phone className="h-5 w-5" /></a>
        </>}
      </div>

      {/* ---------- Tiền ---------- */}
      <button onClick={() => nav(`/billing/${fam.id}/${m}`)} className="card w-full text-left active:scale-[.99]">
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-muted">
              {fam.billing === 'package' ? (bal > 0 ? 'Đã dạy quá gói, đang nợ' : 'Gói đã đóng còn') : bal > 0 ? (fam.billing === 'advance' ? 'Cần thu tháng này' : 'Còn phải thu') : bal < 0 ? (fam.billing === 'advance' ? 'Thu dư, trừ vào tháng sau' : 'Phụ huynh đã trả trước') : 'Học phí'}
            </span>
            <span className={'block text-[24px] font-bold tabular ' + (bal > 0 ? 'text-red-500' : fam.billing === 'package' || bal < 0 ? 'text-emerald-600' : '')}>
              {fam.billing === 'package' && bal <= 0 ? `${credit} buổi` : bal ? fmt(Math.abs(bal)) : 'Đã thu đủ'}
            </span>
            {owingM > 1 && <Badge tone="red">Nợ {owingM} tháng</Badge>}
          </span>
          <span className="flex items-center gap-1 text-[14px] font-semibold text-primary"><Receipt className="h-4 w-4" />Phiếu học phí<ChevronRight className="h-4 w-4" /></span>
        </div>
        {fam.billing === 'package' && (
          <div className="mt-3">
            <div className="flex gap-1">
              {Array.from({ length: fam.packageSize || 8 }, (_, i) => (
                <span key={i} className={'h-2 flex-1 rounded-full ' + (i < credit ? 'bg-emerald-500' : 'bg-black/[.08] dark:bg-white/10')} />
              ))}
            </div>
            <div className="mt-1.5 text-[12px] text-muted">Gói {fam.packageSize || 8} buổi = {fmt(packageAmount(db, fam))}{credit <= 1 && ' · nên nhắc phụ huynh đóng gói mới'}</div>
          </div>
        )}
      </button>

      <div className="grid grid-cols-4 gap-2">
        {[
          { icon: <Wallet />, label: 'Ghi nhận tiền', on: () => setPaying(true) },
          { icon: <CalendarPlus />, label: 'Buổi ngoài lịch', on: () => setAdding('extra') },
          { icon: <ShoppingBag />, label: 'Khoản phát sinh', on: () => setCharging(true) },
          { icon: <FileText />, label: 'Báo cáo tháng', on: () => nav(`/report/${kids.find((k) => k.status !== 'stopped')?.id || kids[0]?.id}/${m}`) },
        ].map((a) => (
          <button key={a.label} onClick={a.on} className="card flex flex-col items-center gap-1.5 !px-1.5 !py-3 text-center text-[12px] leading-tight font-semibold active:scale-95">
            <span className="text-primary [&>svg]:h-6 [&>svg]:w-6">{a.icon}</span>{a.label}
          </button>
        ))}
      </div>

      {mk !== 0 && (
        <div className="flex items-center gap-3 rounded-2xl bg-amber-500/12 p-4">
          <span className="flex-1 text-[15px]">{mk > 0 ? <>Còn nợ <b>{mk} buổi dạy bù</b></> : <>Đã dạy bù dư {-mk} buổi</>}</span>
          <button className="btn btn-soft btn-sm" onClick={async () => {
            if (mk > 0 && !(await confirm({ title: `Không bù ${mk} buổi nữa?`, text: 'Bỏ hết số buổi nợ dạy bù của học sinh này. Bấm Hoàn tác nếu lỡ tay.', ok: 'Không bù nữa' }))) return
            const undo = withUndo(() => waiveMakeup(fam.id)); toast(mk > 0 ? 'Đã bỏ nợ dạy bù' : 'Đã bỏ qua', 'ok', undo)
          }}>{mk > 0 ? 'Không bù nữa' : 'Bỏ qua'}</button>
          {mk > 0 && <button className="btn btn-primary btn-sm" onClick={() => setAdding('makeup')}>Xếp buổi bù</button>}
        </div>
      )}

      <Section title={`Các bé · ${kids.length}`}>
        <div className="list">
          {kids.map((k) => (
            <button key={k.id} onClick={() => nav(`/report/${k.id}/${m}`)} className="flex w-full items-center gap-3 p-3.5 text-left active:bg-black/[.03]">
              <Avatar name={k.name} size={38} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{k.name}</span>
                <span className="block truncate text-[13px] text-muted">{[k.grade, k.subject, k.book].filter(Boolean).join(' · ') || 'Chưa có thông tin lớp, môn'}</span>
              </span>
              {k.status !== 'active' ? <Badge>{k.status === 'paused' ? 'Tạm nghỉ' : 'Đã dừng'}</Badge>
                : fam.billing !== 'monthly' && <span className="text-[13px] text-muted tabular">{fmt(k.fee)}</span>}
              <ChevronRight className="h-4 w-4 text-muted" />
            </button>
          ))}
        </div>
      </Section>

      <Section title="Lịch cố định" right={<LinkBtn onClick={() => setSlotEdit({})}><Plus className="h-4 w-4" /> Thêm</LinkBtn>}>
        {slots.length ? (
          <div className="list">
            {slots.map((s) => (
              <div key={s.id} className="flex items-center gap-3 p-3.5">
                <button className="min-w-0 flex-1 text-left" onClick={() => setSlotEdit({ slot: s })}>
                  <span className="block font-semibold">{WD_LONG[s.weekday]} · {s.start}–{addMinutes(s.start, s.minutes)}{s.subject && <span className="text-primary"> · {s.subject}</span>}</span>
                  <span className="block text-[13px] text-muted">
                    {s.members.map((x) => nameOf(x.studentId) + (fam.billing !== 'monthly' ? ` ${fmt(x.fee)}` : '')).join(' + ')} · {fmtDur(s.minutes)}
                  </span>
                  <span className="mt-1 flex gap-1">
                    {s.members.length > 1 && <Badge tone="blue">Học chung</Badge>}
                    {s.from > today() && <Badge tone="amber">Từ {fmtDay(s.from)}</Badge>}
                  </span>
                </button>
                <button aria-label="Bỏ khung lịch" className="rounded-full p-2 text-muted active:bg-black/5" onClick={async () => {
                  if (await confirm({ title: 'Bỏ khung lịch này?', text: 'Các buổi sắp tới chưa dạy sẽ bị xoá. Lịch sử giữ nguyên.', ok: 'Bỏ lịch', danger: true })) {
                    const undo = withUndo(() => endSlot(s.id)); toast('Đã bỏ khung lịch', 'ok', undo)
                  }
                }}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        ) : <button className="card w-full border-2 border-dashed border-primary/30 text-center text-[15px] font-semibold text-primary" onClick={() => setSlotEdit({})}>+ Đặt lịch dạy hằng tuần</button>}
      </Section>

      {pays.length > 0 && (
        <Section title="Đã nhận tiền">
          <div className="list">
            {pays.map((p) => (
              <button key={p.id} className="flex w-full items-center gap-3 p-3.5 text-left text-[15px] active:bg-black/5" onClick={() => setEditPay(p)}>
                <span className="min-w-0 flex-1"><span className="block">{fmtDay(p.date)} · {p.method === 'bank' ? 'Chuyển khoản' : 'Tiền mặt'}</span>
                  {p.note && <span className="block truncate text-[13px] text-muted">{p.note}</span>}</span>
                <b className="text-emerald-600 tabular">+{fmt(p.amount)}</b>
                <Pencil className="h-4 w-4 text-muted" />
              </button>
            ))}
          </div>
          <p className="px-1 pt-1 text-[13px] text-muted">Bấm vào một khoản để sửa hoặc xoá</p>
        </Section>
      )}

      <Section title="Lịch sử buổi học">
        <div className="space-y-2">
          {(allHist ? hist : hist.slice(0, 5)).map((s) => <SessionRow key={s.id} s={s} onOpen={setOpen} showDate={fmtDay(s.date)} />)}
          {!hist.length && <p className="px-1 text-[14px] text-muted">Chưa có buổi nào</p>}
          {hist.length > 5 && !allHist && <button className="w-full py-2 text-[14px] font-semibold text-primary" onClick={() => setAllHist(true)}>Xem tất cả {hist.length} buổi</button>}
        </div>
      </Section>

      <div className="grid grid-cols-2 gap-2 pt-2">
        <button className="btn btn-ghost" onClick={async () => {
          if (fam.archived) { archiveFamily(fam.id, false); toast('Đã dạy lại') }
          else if (await confirm({ title: `Ngưng dạy ${fam.name}?`, text: 'Không tạo buổi mới nữa. Lịch sử và tiền nợ vẫn giữ để thu.', ok: 'Ngưng dạy' })) { archiveFamily(fam.id, true); toast('Đã chuyển vào mục Đã ngưng dạy') }
        }}><Archive className="h-4 w-4" /> {fam.archived ? 'Dạy lại' : 'Ngưng dạy'}</button>
        <button className="btn btn-danger" onClick={async () => {
          if (await confirm({ title: `Xoá hẳn ${fam.name}?`, text: 'Mọi buổi học và khoản tiền sẽ bị xoá, không khôi phục được.', ok: 'Xoá hẳn', danger: true })) { deleteFamily(fam.id); nav('/families', { replace: true }) }
        }}><Trash2 className="h-4 w-4" /> Xoá</button>
      </div>

      <SlotSheet fam={fam} slot={slotEdit?.slot} opened={!!slotEdit} onClose={() => setSlotEdit(null)} />
      <SessionSheet id={open} onClose={() => setOpen(null)} />
      <AddSessionSheet opened={!!adding} kind={adding || 'extra'} familyId={fam.id} onClose={() => setAdding(null)} onCreated={setOpen} />
      <PaymentSheet fam={fam} opened={paying} onClose={() => setPaying(false)} />
      <PaymentSheet fam={fam} opened={!!editPay} edit={editPay} onClose={() => setEditPay(null)} />
      <ChargeSheet fam={fam} opened={charging} onClose={() => setCharging(false)} />
    </Screen>
  )
}
