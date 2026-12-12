import { useEffect, useState } from 'react'
import { Bell, BellRing, Send } from 'lucide-react'
import { type PushPrefs, type PushState, disablePush, enablePush, pushPrefs, pushState, savePushPrefs, testPush } from '@/lib/push'
import { LEAD_OPTIONS } from '@/lib/reminders'
import { useSync } from '@/data/sync'
import { Choice, Field, NavRow, Sheet, Switch, useToast } from '@/components/ui'

/** Cài đặt → Nhắc buổi dạy: một dòng tóm tắt, chạm mở bảng bật/tắt thông báo trước giờ dạy + nhắc chốt buổi */
export function ReminderRow() {
  const [open, setOpen] = useState(false)
  const s = useSync()
  const toast = useToast()
  const [state, setState] = useState<PushState | null>(null)
  const [prefs, setPrefs] = useState<PushPrefs>({ lead: 15, hideNames: false })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    pushState().then(async (st) => {
      setState(st)
      if (st === 'on') { const p = await pushPrefs(); if (p) setPrefs(p) }
    }, () => setState('unsupported'))
  }, [s.userId])

  if (!s.userId || state === null) return null

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try { await fn() } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false); setState(await pushState().catch(() => 'unsupported' as const)) }
  }
  const change = (p: PushPrefs) => { setPrefs(p); run(() => savePushPrefs(p)) }

  const summary = state === 'on' ? `Đang bật · trước ${prefs.lead < 60 ? prefs.lead + ' phút' : '1 tiếng'}`
    : state === 'off' ? 'Đang tắt' : state === 'denied' ? 'Đã chặn thông báo' : state === 'need-install' ? 'Cần thêm app ra màn hình chính' : 'Trình duyệt chưa hỗ trợ'

  return (
    <>
      <NavRow icon={<Bell />} label="Nhắc buổi dạy" value={summary} warn={state === 'denied' || state === 'need-install'} onClick={() => setOpen(true)} testId="reminder-row" />
      <Sheet opened={open} onClose={() => setOpen(false)} title="Nhắc buổi dạy">
      <div className="space-y-3" data-testid="reminder-card">
        {state === 'need-install' && <p className="text-[14px]">iPhone chỉ nhận thông báo khi app đã được <b>thêm ra màn hình chính</b>. Thêm xong, mở Pinlesson từ icon rồi bật nhắc ở đây.</p>}
        {state === 'unsupported' && <p className="text-[14px] text-muted">Trình duyệt này chưa hỗ trợ thông báo. Hãy mở bằng Chrome (Android) hoặc Safari (iPhone).</p>}
        {state === 'denied' && <p className="text-[14px]">Bạn đã chặn thông báo cho Pinlesson. Vào <b>Cài đặt của máy → Thông báo</b> (hoặc biểu tượng ổ khoá cạnh địa chỉ trang) để cho phép lại.</p>}
        {(state === 'on' || state === 'off') && <>
          <Switch on={state === 'on'} label={<span className="flex items-center gap-2"><BellRing className="h-4 w-4 text-primary" />Nhắc trên máy này</span>}
            sub="Báo trước giờ dạy và nhắc chốt buổi khi hết giờ"
            onChange={(v) => { if (!busy) run(() => (v ? enablePush(prefs).then(() => toast('Đã bật nhắc buổi dạy', 'ok')) : disablePush())) }} />
          {state === 'on' && <>
            <Field label="Nhắc trước"><Choice value={prefs.lead} onChange={(v) => change({ ...prefs, lead: v })} options={LEAD_OPTIONS.map((m) => ({ v: m as number, label: m < 60 ? `${m} phút` : '1 tiếng' }))} /></Field>
            <Switch on={prefs.hideNames} label="Ẩn tên học sinh trên màn hình khoá" sub="Chỉ hiện giờ dạy, không hiện tên" onChange={(v) => change({ ...prefs, hideNames: v })} />
            <button className="btn btn-soft w-full" disabled={busy} onClick={() => run(() => testPush().then((m) => toast(m, 'ok')))}>
              <Send className="h-4 w-4" /> Gửi thử thông báo
            </button>
          </>}
          <p className="text-[12px] text-muted">Thông báo có thể đến trễ tối đa 5 phút. Mỗi máy bật riêng.</p>
        </>}
      </div>
      </Sheet>
    </>
  )
}
