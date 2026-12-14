import { useState, type ReactNode } from 'react'
import { Bug, HeartHandshake, Lightbulb, MessageCircle, MessageSquareHeart, Send } from 'lucide-react'
import { donateVisible, isStoreBuild, useConfig } from '@/lib/config'
import { isStandalone, platform } from '@/lib/device'
import { addDays, today } from '@/lib/date'
import { sb } from '@/lib/supabase'
import { useDB } from '@/data/store'
import { DonateBody } from '@/components/Donate'
import { Choice, Field, NavRow, Sheet, useToast } from '@/components/ui'

type Kind = 'bug' | 'idea' | 'other'
const KINDS: { v: Kind; label: ReactNode }[] = [
  { v: 'bug', label: <span className="flex items-center gap-1.5"><Bug className="h-4 w-4" />Báo lỗi</span> },
  { v: 'idea', label: <span className="flex items-center gap-1.5"><Lightbulb className="h-4 w-4" />Muốn có tính năng</span> },
  { v: 'other', label: <span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" />Khác</span> },
]
const HINT: Record<Kind, string> = {
  bug: 'Bạn đang làm gì thì bị lỗi? App hiện gì? Càng cụ thể mình càng sửa nhanh.',
  idea: 'Bạn muốn app làm được gì thêm? Hiện giờ bạn đang làm việc đó bằng cách nào?',
  other: 'Điều gì bạn thích hoặc chưa thích ở Pinlesson?',
}

async function sendFeedback(kind: Kind, body: string, contact: string) {
  const meta = { platform: platform(), standalone: isStandalone(), store: isStoreBuild(), screen: `${screen.width}x${screen.height}`, ua: navigator.userAgent, path: location.hash.slice(0, 60) }
  const { error } = await (await sb()).functions.invoke('feedback', { body: { kind, body, contact, meta } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? await ctx.json().then((j: { error?: string }) => j.error, () => '') : ''
    throw new Error(msg || 'Chưa gửi được, kiểm tra mạng rồi thử lại nhé')
  }
}

/** Nội dung bảng góp ý; gửi xong hiện lời cảm ơn (+ 1 dòng nhỏ về quỹ phát hành nếu đang bật) */
export function FeedbackSheet({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const cfg = useConfig()
  const toast = useToast()
  const [kind, setKind] = useState<Kind>('idea')
  const [body, setBody] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [donate, setDonate] = useState(false)
  const close = () => { onClose(); setTimeout(() => { setSent(false); setDonate(false) }, 400) }
  const submit = async () => {
    setBusy(true)
    try { await sendFeedback(kind, body.trim(), contact.trim()); setSent(true); setBody(''); setContact('') } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }
  return (
    <Sheet opened={opened} onClose={close} title={donate ? cfg.donate.title : sent ? 'Cảm ơn bạn!' : 'Góp ý cho Pinlesson'}>
      {donate ? <DonateBody d={cfg.donate} /> : sent ? (
        <div className="space-y-4 text-center" data-testid="feedback-thanks">
          <MessageSquareHeart className="mx-auto h-12 w-12 text-primary" />
          <p className="text-[15px]">Mình đã nhận được và sẽ đọc kỹ từng góp ý. Nếu bạn để lại Zalo/email, mình sẽ trả lời khi có tin.</p>
          <button className="btn btn-primary w-full" onClick={close}>Đóng</button>
          {donateVisible(cfg) && <button className="flex w-full items-center justify-center gap-1.5 text-[13px] text-muted underline" onClick={() => setDonate(true)}>
            <HeartHandshake className="h-4 w-4" />Nếu app có ích, bạn có thể góp quỹ phát hành app</button>}
        </div>
      ) : (
        <div className="space-y-3" data-testid="feedback-form">
          <Choice value={kind} onChange={setKind} options={KINDS} />
          <Field label="Nội dung"><textarea className="field min-h-32" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={HINT[kind]} /></Field>
          <Field label="Zalo hoặc email (tuỳ chọn)" hint="Chỉ để mình hỏi thêm hoặc báo khi đã sửa xong."><input className="field" maxLength={100} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="0912… hoặc ten@gmail.com" /></Field>
          <button className="btn btn-primary w-full" disabled={busy || body.trim().length < 3} onClick={submit}><Send className="h-4 w-4" /> Gửi góp ý</button>
          <p className="text-center text-[12px] text-muted">App tự gửi kèm loại máy và trình duyệt để dễ tìm lỗi, không gửi dữ liệu học sinh.</p>
        </div>
      )}
    </Sheet>
  )
}

/** Dòng "Góp ý" trong Cài đặt */
export function FeedbackRow() {
  const { features } = useConfig()
  const [open, setOpen] = useState(false)
  if (!features.feedback) return null
  return (
    <>
      <NavRow icon={<MessageSquareHeart />} label="Góp ý cho Pinlesson" value="Báo lỗi, xin tính năng · 30 giây" onClick={() => setOpen(true)} testId="row-feedback" />
      <FeedbackSheet opened={open} onClose={() => setOpen(false)} />
    </>
  )
}

const NUDGE = 'pinlesson.feedbackNudge'

/** Gợi ý góp ý trên màn Hôm nay: chỉ 1 lần, sau khi đã dùng app ≥ 14 ngày (tính từ nhà học sinh đầu tiên) */
export function FeedbackNudge() {
  const { features } = useConfig()
  const db = useDB()
  const [hidden, setHidden] = useState(() => { try { return !!localStorage.getItem(NUDGE) } catch { return true } })
  const [open, setOpen] = useState(false)
  const first = db.families.map((f) => f.createdAt).filter(Boolean).sort()[0]
  const eligible = features.feedback && features.feedbackNudge && !!first && addDays(first, 14) <= today()
  const done = () => { try { localStorage.setItem(NUDGE, today()) } catch { /* bỏ qua */ } setHidden(true) }
  return (
    <>
      {eligible && !hidden && (
        <div className="nudge card flex items-center gap-3" data-testid="feedback-nudge">
          <MessageSquareHeart className="h-6 w-6 shrink-0 text-primary" />
          <div className="min-w-0 flex-1 text-[14px]"><b className="block">Bạn dùng Pinlesson được 2 tuần rồi</b><span className="text-muted">Góp ý trong 30 giây để app hợp với bạn hơn?</span></div>
          <div className="flex shrink-0 flex-col gap-1">
            <button className="btn btn-primary btn-sm" onClick={() => { done(); setOpen(true) }}>Góp ý</button>
            <button className="text-[12px] text-muted" onClick={done}>Bỏ qua</button>
          </div>
        </div>
      )}
      <FeedbackSheet opened={open} onClose={() => setOpen(false)} />
    </>
  )
}
