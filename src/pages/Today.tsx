import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarPlus, Check, CheckCheck, ChevronRight, CircleDollarSign, LoaderCircle, MapPin, Sparkles, UsersRound } from 'lucide-react'
import type { Family, Session } from '@/data/types'
import { getDB, useDB } from '@/data/store'
import { addSession, checkIn, quickDone, seedDemo } from '@/data/actions'
import { makeupOwed, monthSummary } from '@/lib/billing'
import { dueOf } from '@/lib/insights'
import { addDays, addMinutes, at, fmtDay, monthOf, nowHM, today } from '@/lib/date'
import { getPosition, within } from '@/lib/geo'
import { byTime } from '@/lib/schedule'
import { fmt, short } from '@/lib/money'
import { Avatar, Badge, Empty, LinkBtn, Money, Screen, Section, haptic, useToast } from '@/components/ui'
import { AddSessionSheet, SessionRow, isLive } from '@/components/SessionRow'
import { SessionSheet } from '@/components/SessionSheet'
import { AnnounceBanner } from '@/components/Banner'
import { FeedbackNudge } from '@/components/Feedback'
import { DonorsCard } from '@/components/Donate'

const greet = () => { const h = new Date().getHours(); return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối' }
const WD_FULL = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']

const HOUR = 3600000
/** Đã ghi rồi: đã chốt hoặc đã check-in */
const recorded = (s: Session) => s.status === 'done' || !!s.checkIn

/**
 * Buổi hôm nay của nhà này gần giờ hiện tại nhất.
 * Ưu tiên buổi đã ghi còn trong khung giờ (1 tiếng trước giờ bắt đầu → 1 tiếng sau khi kết thúc):
 * bấm "Tôi đã đến" lần nữa thì mở lại buổi đó, không tạo buổi trùng.
 */
function sessionNear(fam: Family, now = new Date()): Session | undefined {
  const t = today(), n = now.getTime()
  const list = getDB().sessions.filter((s) => s.familyId === fam.id && s.date === t && s.status !== 'cancelled')
  const dist = (s: Session) => Math.abs(at(s.date, s.start).getTime() - n)
  const byDist = (a: Session, b: Session) => dist(a) - dist(b)
  const recent = list.filter((s) => {
    if (!recorded(s)) return false
    const st = at(s.date, s.start).getTime()
    return n >= st - HOUR && n <= st + s.minutes * 60000 + HOUR
  })
  if (recent.length) return recent.sort(byDist)[0]
  return list.filter((s) => s.status === 'planned' && !s.checkIn).sort(byDist)[0]
}

function untilText(ms: number) {
  const m = Math.round(ms / 60000)
  return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} tiếng${m % 60 ? ` ${m % 60} phút` : ''}`
}

/** Cập nhật mỗi phút để đếm ngược / trạng thái "đang dạy" */
function useMinute() {
  const [, set] = useState(0)
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), 30000); return () => clearInterval(t) }, [])
}

type Hit = { fam: Family; session?: Session; d: number }

export default function Today() {
  useMinute()
  const db = useDB()
  const nav = useNavigate()
  const toast = useToast()
  const [open, setOpen] = useState<string | null>(null)
  // mở từ thông báo nhắc: #/?s=<mã buổi> hoặc #/?slot=<lịch cố định>&d=<ngày> (buổi chưa sinh lúc gửi)
  const [q, setQ] = useSearchParams()
  useEffect(() => {
    const sid = q.get('s'), slot = q.get('slot'), d = q.get('d')
    if (!sid && !slot) return
    const s = sid ? db.sessions.find((x) => x.id === sid) : db.sessions.find((x) => x.slotId === slot && x.slotDate === d)
    if (s) setOpen(s.id)
  }, [q, db.sessions]) // eslint-disable-line react-hooks/exhaustive-deps
  // xoá ?s= khi đóng (xoá ngay lúc mở thì trang được dựng lại và mất hộp thoại)
  const closeSheet = () => { setOpen(null); if (q.size) setQ({}, { replace: true }) }
  const [adding, setAdding] = useState(false)
  const [locating, setLocating] = useState(false)
  const [hits, setHits] = useState<{ list: Hit[]; acc: number } | null>(null)
  const t = today()
  const now = new Date()
  const nowT = nowHM(now)
  const sum = monthSummary(db, monthOf(t))
  const active = db.families.filter((f) => !f.archived)

  const ss = [...db.sessions].sort(byTime)
  const pending = ss.filter((s) => s.status === 'planned' && s.date >= addDays(t, -31) &&
    (s.date < t || (s.date === t && addMinutes(s.start, s.minutes) <= nowT && !isLive(s, now))))
  const todays = ss.filter((s) => s.date === t && !pending.includes(s))
  const next = todays.find((s) => s.status === 'planned' && at(s.date, s.start) > now)
  const upcoming = ss.filter((s) => s.date > t && s.date <= addDays(t, 2) && s.status === 'planned').slice(0, 3)
  const owes = active.map((f) => ({ f, n: makeupOwed(db, f.id) })).filter((x) => x.n > 0)
  const dues = db.families.map((f) => dueOf(db, f, t)).filter((x) => !!x).sort((a, b) => b.amount - a.amount)

  const locate = useCallback(async (silent: boolean) => {
    setLocating(!silent)
    try {
      const p = await getPosition()
      const list = within(getDB().families.filter((f) => !f.archived), p.coords.latitude, p.coords.longitude, getDB().settings.radiusM + Math.min(p.coords.accuracy, 100))
      if (!list.length) { if (!silent) toast('Không ở gần nhà học sinh nào đã lưu vị trí', 'err'); return }
      setHits({ list: list.map((x) => ({ fam: x.item, session: sessionNear(x.item), d: Math.round(x.d) })), acc: Math.round(p.coords.accuracy) })
    } catch (e) {
      if (!silent) toast((e as Error).message, 'err')
    } finally { setLocating(false) }
  }, [toast])

  // Mở app: nếu đã có quyền vị trí thì tự kiểm tra (bản "nhắc + chạm")
  useEffect(() => {
    navigator.permissions?.query({ name: 'geolocation' }).then((r) => { if (r.state === 'granted') locate(true) }).catch(() => {})
  }, [locate])

  const startAt = (h: Hit) => {
    if (h.session && recorded(h.session)) { setHits(null); setOpen(h.session.id); return }
    let id = h.session?.id
    if (!id) {
      const kids = db.students.filter((s) => s.familyId === h.fam.id && s.status === 'active').map((s) => s.id)
      if (!kids.length) return toast('Học sinh này đang tạm nghỉ', 'err')
      id = addSession(h.fam.id, 'regular', t, nowT.slice(0, 3) + (Number(nowT.slice(3)) < 30 ? '00' : '30'), 90, kids)
    }
    haptic(18)
    checkIn(id, 'geo', h.fam.lat != null ? { lat: h.fam.lat, lng: h.fam.lng! } : undefined)
    setHits(null)
    setOpen(id)
  }

  /* ---------- Lần đầu mở app ---------- */
  if (!db.families.length) return (
    <Screen title="Pinlesson" sub="Sổ dạy kèm của gia sư">
      <Empty icon={<UsersRound />} title="Chào bạn!" text="Ghi buổi dạy 1 chạm, tự tính học phí cho cả nhà nhiều con, gửi phiếu kèm mã QR qua Zalo.">
        <div className="mt-6 w-full max-w-xs space-y-2">
          <button className="btn btn-primary w-full" onClick={() => nav('/family/new')}>Thêm học sinh đầu tiên</button>
          {import.meta.env.DEV && <button className="btn btn-soft w-full" onClick={() => { seedDemo(); toast('Đã tạo dữ liệu mẫu') }}><Sparkles className="h-4 w-4" /> Dùng thử với dữ liệu mẫu</button>}
        </div>
      </Empty>
      <div className="list">
        {[['1', 'Thêm học sinh', 'Tên, lịch học, học phí: 1 màn là xong'], ['2', 'Chạm ✓ sau mỗi buổi', 'App tự tạo buổi theo lịch, đã dạy từ đầu tháng cũng được'], ['3', 'Gửi phiếu học phí', 'Cuối tháng có sẵn phiếu + mã QR + tin nhắn Zalo']].map(([n, a, b]) => (
          <div key={n} className="flex items-center gap-3 p-3.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 font-bold text-primary">{n}</span>
            <span><span className="block font-semibold">{a}</span><span className="block text-[13px] text-muted">{b}</span></span>
          </div>
        ))}
      </div>
    </Screen>
  )

  const setup = [
    { done: db.slots.length > 0, label: 'Đặt lịch dạy hằng tuần', go: () => nav('/family/' + active[0]?.id) },
    { done: !!db.settings.bankAcc, label: 'Thêm số tài khoản để phiếu có mã QR', go: () => nav('/settings') },
    { done: active.some((f) => f.lat != null), label: 'Lưu vị trí nhà học sinh (khi đang ở đó)', go: () => nav('/family/' + active[0]?.id + '/edit') },
  ]
  const setupLeft = setup.filter((x) => !x.done)

  return (
    <Screen title={greet()} sub={`${WD_FULL[now.getDay()]}, ${fmtDay(t).slice(4)} · ${todays.length ? `${todays.length} buổi hôm nay` : 'Hôm nay không có lịch'}`}>
      <Link to="/stats" className="hero block rounded-2xl p-5 text-white">
        <div className="flex items-center justify-between text-[13px] text-white/80"><span>Thu nhập tháng {Number(t.slice(5, 7))}</span><span className="flex items-center gap-0.5">Thống kê <ChevronRight className="h-4 w-4" /></span></div>
        <div className="text-[34px] leading-tight font-bold"><Money value={sum.earned} /></div>
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-white/12 p-2.5 text-[12px]">
          <span><span className="block text-white/70">Buổi đã dạy</span><b className="text-[15px]">{sum.sessions}</b></span>
          <span><span className="block text-white/70">Đã thu</span><b className="text-[15px]">{short(sum.collected)}</b></span>
          <span><span className="block text-white/70">Còn phải thu</span><b className="text-[15px]">{short(sum.outstanding)}</b></span>
        </div>
      </Link>

      {/* Lời nhắc: chỉ hiện 1 cái đầu tiên (.nudge ~ .nudge ẩn), ưu tiên thông báo > góp ý > ủng hộ */}
      <AnnounceBanner />
      <FeedbackNudge />
      <DonorsCard onOpen={() => nav('/settings?donate')} />

      {setupLeft.length > 0 && (
        <div className="card">
          <div className="mb-2 flex items-center justify-between"><b className="text-[15px]">Hoàn tất cài đặt</b><span className="text-[13px] text-muted">{setup.length - setupLeft.length}/{setup.length}</span></div>
          <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-black/[.06] dark:bg-white/10"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((setup.length - setupLeft.length) / setup.length) * 100}%` }} /></div>
          {setupLeft.map((x) => (
            <button key={x.label} onClick={x.go} className="flex w-full items-center gap-2 py-1.5 text-left text-[14px]">
              <span className="h-4 w-4 rounded-full border-2 border-black/20 dark:border-white/30" /><span className="flex-1">{x.label}</span><ChevronRight className="h-4 w-4 text-muted" />
            </button>
          ))}
        </div>
      )}

      {/* ---------- Đến nhà học sinh ---------- */}
      {hits ? (
        <div className="card fade-up ring-2 ring-primary/40" data-testid="geo-hint">
          <div className="mb-2 flex items-center gap-2 text-[13px] text-muted"><MapPin className="h-4 w-4 text-primary" /> Vị trí của bạn (sai số ~{hits.acc}m)</div>
          {hits.list.length > 1 && <p className="mb-2 text-[14px]">Có {hits.list.length} nhà ở gần, bạn đang ở nhà nào?</p>}
          <div className="space-y-2">
            {hits.list.map((h) => (
              <div key={h.fam.id} className="flex items-center gap-3">
                <Avatar name={h.fam.name} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{h.fam.name} <span className="text-[13px] font-normal text-muted">~{h.d}m</span></span>
                  <span className="block text-[13px] text-muted">{!h.session ? 'Không có lịch hôm nay, tạo buổi mới' : recorded(h.session) ? `Buổi ${h.session.start} đã ghi rồi` : `Buổi ${h.session.start} hôm nay`}</span>
                </span>
                <button className="btn btn-primary btn-sm" onClick={() => startAt(h)}>{h.session && recorded(h.session) ? 'Xem buổi' : 'Bắt đầu buổi'}</button>
              </div>
            ))}
          </div>
          <button className="mt-2 w-full py-1 text-[14px] text-muted" onClick={() => setHits(null)}>Để sau</button>
        </div>
      ) : (
        <button className="btn btn-soft w-full" disabled={locating} onClick={() => locate(false)}>
          {locating ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <MapPin className="h-5 w-5" />} Tôi đã đến nhà học sinh
        </button>
      )}

      {pending.length > 0 && (
        <Section title={`Chờ xác nhận · ${pending.length}`} right={pending.length > 1 && (
          <LinkBtn onClick={() => { haptic(18); const undo = quickDone(pending.map((s) => s.id)); toast(`Đã chốt ${pending.length} buổi là đã dạy`, 'ok', undo) }}>
            <CheckCheck className="h-4 w-4" /> Chốt tất cả
          </LinkBtn>
        )}>
          <p className="mb-2 px-1 text-[13px] text-muted">Đã qua giờ mà chưa chốt. Chạm ✓ nếu đã dạy, chạm vào buổi nếu có bé nghỉ.</p>
          <div className="space-y-2">{pending.map((s) => <SessionRow key={s.id} s={s} onOpen={setOpen} showDate={s.date === t ? undefined : fmtDay(s.date)} />)}</div>
        </Section>
      )}

      <Section title="Hôm nay" right={<LinkBtn onClick={() => setAdding(true)}><CalendarPlus className="h-4 w-4" /> Buổi ngoài lịch</LinkBtn>}>
        {next && <p className="mb-2 px-1 text-[14px]">Buổi tiếp theo <b>{db.families.find((f) => f.id === next.familyId)?.name}</b> sau <b className="text-primary">{untilText(at(next.date, next.start).getTime() - now.getTime())}</b></p>}
        {todays.length
          ? <div className="space-y-2">{todays.map((s) => <SessionRow key={s.id} s={s} onOpen={setOpen} />)}</div>
          : <div className="card flex items-center gap-3 text-[15px] text-muted"><Check className="h-5 w-5" /> Hôm nay không có lịch dạy</div>}
      </Section>

      {dues.length > 0 && (
        <Section title="Cần thu học phí" right={<LinkBtn onClick={() => nav('/billing')}>Xem tất cả</LinkBtn>}>
          <div className="list">
            {dues.slice(0, 4).map((d) => (
              <button key={d.fam.id} onClick={() => nav(`/billing/${d.fam.id}/${monthOf(t)}`)} className="flex w-full items-center gap-3 p-3.5 text-left active:bg-black/[.03]">
                <span className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-full ' + (d.level === 'late' ? 'bg-red-500/12 text-red-600' : d.level === 'due' ? 'bg-amber-500/15 text-amber-600' : 'bg-primary/10 text-primary')}>
                  <CircleDollarSign className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{d.fam.name}</span><span className="block text-[13px] text-muted">{d.why}</span></span>
                <b className="tabular">{fmt(d.amount)}</b><ChevronRight className="h-4 w-4 text-muted" />
              </button>
            ))}
          </div>
        </Section>
      )}

      {owes.length > 0 && (
        <Section title="Còn nợ dạy bù">
          <div className="list">
            {owes.map(({ f, n }) => (
              <button key={f.id} onClick={() => nav('/family/' + f.id)} className="flex w-full items-center gap-3 p-3.5 text-left">
                <Avatar name={f.name} size={36} /><span className="flex-1 font-semibold">{f.name}</span><Badge tone="amber">{n} buổi</Badge><ChevronRight className="h-4 w-4 text-muted" />
              </button>
            ))}
          </div>
        </Section>
      )}

      {upcoming.length > 0 && (
        <Section title="Sắp tới" right={<LinkBtn onClick={() => nav('/schedule')}>Xem lịch</LinkBtn>}>
          <div className="space-y-2">{upcoming.map((s) => <SessionRow key={s.id} s={s} onOpen={setOpen} showDate={fmtDay(s.date)} />)}</div>
        </Section>
      )}

      <SessionSheet id={open} onClose={closeSheet} />
      <AddSessionSheet opened={adding} onClose={() => setAdding(false)} onCreated={setOpen} />
    </Screen>
  )
}
