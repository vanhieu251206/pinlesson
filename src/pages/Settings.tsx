import { useState } from 'react'
import { CalendarX, MapPin, Sparkles, Wallet } from 'lucide-react'
import type { Settings as S } from '@/data/types'
import { update, useDB } from '@/data/store'
import { seedDemo } from '@/data/actions'
import { BANKS, bankName } from '@/lib/invoice'
import { SyncCard } from '@/components/SyncCard'
import { InstallCard } from '@/components/InstallCard'
import { ReminderRow } from '@/components/ReminderCard'
import { FeedbackRow } from '@/components/Feedback'
import { DonateRow } from '@/components/Donate'
import { donateVisible, useConfig } from '@/lib/config'
import { Choice, Field, NavRow, Screen, Section, Sheet, Switch, useConfirm, useToast } from '@/components/ui'

type Panel = 'bank' | 'policy' | 'geo' | null

export default function Settings() {
  const db = useDB()
  const cfg = useConfig()
  const toast = useToast()
  const confirm = useConfirm()
  const [panel, setPanel] = useState<Panel>(null)
  const close = () => setPanel(null)
  const s = db.settings
  const p = s.defaultPolicy
  const set = (v: Partial<S>) => update((d) => { Object.assign(d.settings, v) })
  const setPol = (v: Partial<S['defaultPolicy']>) => update((d) => { Object.assign(d.settings.defaultPolicy, v) })

  const bankOk = !!(s.bankBin && s.bankAcc)
  const bankSum = bankOk ? `${bankName(s.bankBin)} · ••${s.bankAcc.slice(-4)}` : 'Chưa nhập, cần để tạo mã VietQR'
  const polSum = `Báo trước ${p.noticeHours} tiếng · đột xuất thu ${p.lateChargePct}%`

  return (
    <Screen title="Cài đặt">
      <SyncCard />

      <Section title="Dạy học">
        <div className="list">
          <NavRow icon={<Wallet />} label="Tài khoản nhận học phí" value={bankSum} warn={!bankOk} onClick={() => setPanel('bank')} testId="row-bank" />
          <NavRow icon={<CalendarX />} label="Chính sách nghỉ mặc định" value={polSum} onClick={() => setPanel('policy')} testId="row-policy" />
          <NavRow icon={<MapPin />} label="Nhận biết đã đến nhà" value={`Bán kính ${s.radiusM}m`} onClick={() => setPanel('geo')} testId="row-geo" />
          <ReminderRow />
        </div>
      </Section>

      {(cfg.features.feedback || donateVisible(cfg)) && (
        <Section title="Pinlesson">
          <div className="list">
            <FeedbackRow />
            <DonateRow />
          </div>
        </Section>
      )}

      <InstallCard />

      {import.meta.env.DEV && (
        <button className="btn btn-ghost w-full" onClick={async () => {
          if (db.families.length && !(await confirm({ title: 'Thay bằng dữ liệu mẫu?', text: 'Dữ liệu hiện tại sẽ bị xoá.', ok: 'Tạo dữ liệu mẫu', danger: true }))) return
          seedDemo(); toast('Đã tạo dữ liệu mẫu')
        }}><Sparkles className="h-4 w-4" /> Tạo dữ liệu mẫu (chỉ bản dev)</button>
      )}
      <p className="pb-4 text-center text-[12px] text-muted">Pinlesson 1.0 · <a href={import.meta.env.BASE_URL + 'privacy.html'} className="underline">Chính sách quyền riêng tư</a></p>

      <Sheet opened={panel === 'bank'} onClose={close} title="Tài khoản nhận học phí">
        <div className="space-y-3">
          <p className="text-[13px] text-muted">Dùng để tạo mã VietQR trên phiếu học phí gửi phụ huynh.</p>
          <Field label="Tên gia sư"><input className="field" value={s.tutorName} onChange={(e) => set({ tutorName: e.target.value })} placeholder="Cô Hà" /></Field>
          <Field label="Ngân hàng">
            <select className="field" value={s.bankBin} onChange={(e) => set({ bankBin: e.target.value })}>
              <option value="">Chọn ngân hàng</option>
              {BANKS.map((b) => <option key={b.bin} value={b.bin}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Số tài khoản"><input className="field" inputMode="numeric" value={s.bankAcc} onChange={(e) => set({ bankAcc: e.target.value.replace(/\s/g, '') })} /></Field>
          <Field label="Tên chủ tài khoản (không dấu)"><input className="field uppercase" value={s.bankHolder} onChange={(e) => set({ bankHolder: e.target.value.toUpperCase() })} /></Field>
          <button className="btn btn-primary w-full" onClick={close}>Xong</button>
        </div>
      </Sheet>

      <Sheet opened={panel === 'policy'} onClose={close} title="Chính sách nghỉ mặc định">
        <div className="space-y-3">
          <p className="text-[13px] text-muted">Áp dụng cho nhà mới thêm. Nhà cũ giữ chính sách riêng.</p>
          <Field label="Báo trước tối thiểu"><Choice value={p.noticeHours} onChange={(v) => setPol({ noticeHours: v })} options={[2, 6, 12, 24].map((h) => ({ v: h, label: `${h} tiếng` }))} /></Field>
          <Field label="Nghỉ đột xuất thu"><Choice value={p.lateChargePct} onChange={(v) => setPol({ lateChargePct: v })} options={[0, 50, 100].map((x) => ({ v: x, label: `${x}%` }))} /></Field>
          <Switch on={p.makeupOnNotice} onChange={(v) => setPol({ makeupOnNotice: v })} label="Báo trước thì được dạy bù" />
          <button className="btn btn-primary w-full" onClick={close}>Xong</button>
        </div>
      </Sheet>

      <Sheet opened={panel === 'geo'} onClose={close} title="Nhận biết đã đến nhà">
        <div className="space-y-3">
          <Field label="Bán kính"><Choice value={s.radiusM} onChange={(v) => set({ radiusM: v })} options={[100, 150, 250, 400].map((m) => ({ v: m, label: `${m}m` }))} /></Field>
          <p className="text-[13px] text-muted">Bản web chỉ kiểm tra vị trí khi bạn mở app (nhắc + chạm 1 lần). Tự ghi buổi chạy nền cần bản Android.</p>
          <button className="btn btn-primary w-full" onClick={close}>Xong</button>
        </div>
      </Sheet>
    </Screen>
  )
}
