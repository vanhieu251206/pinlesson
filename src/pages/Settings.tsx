import { useRef } from 'react'
import { Download, RotateCcw, Sparkles, Upload } from 'lucide-react'
import type { Settings as S } from '@/data/types'
import { update, useDB } from '@/data/store'
import { exportJSON, importJSON, resetAll, seedDemo } from '@/data/actions'
import { BANKS } from '@/lib/invoice'
import { SyncCard } from '@/components/SyncCard'
import { Choice, Field, Screen, Section, Switch, useConfirm, useToast } from '@/components/ui'

export default function Settings() {
  const db = useDB()
  const toast = useToast()
  const confirm = useConfirm()
  const file = useRef<HTMLInputElement>(null)
  const s = db.settings
  const set = (p: Partial<S>) => update((d) => { Object.assign(d.settings, p) })
  const setPol = (p: Partial<S['defaultPolicy']>) => update((d) => { Object.assign(d.settings.defaultPolicy, p) })

  return (
    <Screen title="Cài đặt">
      <Section title="Tài khoản nhận học phí (để tạo mã VietQR)">
        <div className="card space-y-3">
          <Field label="Tên gia sư"><input className="field" value={s.tutorName} onChange={(e) => set({ tutorName: e.target.value })} placeholder="Cô Hà" /></Field>
          <Field label="Ngân hàng">
            <select className="field" value={s.bankBin} onChange={(e) => set({ bankBin: e.target.value })}>
              <option value="">Chọn ngân hàng</option>
              {BANKS.map((b) => <option key={b.bin} value={b.bin}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Số tài khoản"><input className="field" inputMode="numeric" value={s.bankAcc} onChange={(e) => set({ bankAcc: e.target.value.replace(/\s/g, '') })} /></Field>
          <Field label="Tên chủ tài khoản (không dấu)"><input className="field uppercase" value={s.bankHolder} onChange={(e) => set({ bankHolder: e.target.value.toUpperCase() })} /></Field>
        </div>
      </Section>

      <Section title="Chính sách nghỉ mặc định cho nhà mới">
        <div className="card space-y-3">
          <Field label="Báo trước tối thiểu"><Choice value={s.defaultPolicy.noticeHours} onChange={(v) => setPol({ noticeHours: v })} options={[2, 6, 12, 24].map((h) => ({ v: h, label: `${h} tiếng` }))} /></Field>
          <Field label="Nghỉ đột xuất thu"><Choice value={s.defaultPolicy.lateChargePct} onChange={(v) => setPol({ lateChargePct: v })} options={[0, 50, 100].map((p) => ({ v: p, label: `${p}%` }))} /></Field>
          <Switch on={s.defaultPolicy.makeupOnNotice} onChange={(v) => setPol({ makeupOnNotice: v })} label="Báo trước thì được dạy bù" />
        </div>
      </Section>

      <Section title="Nhận biết đã đến nhà học sinh">
        <div className="card space-y-2">
          <Field label="Bán kính"><Choice value={s.radiusM} onChange={(v) => set({ radiusM: v })} options={[100, 150, 250, 400].map((m) => ({ v: m, label: `${m}m` }))} /></Field>
          <p className="text-[13px] text-muted">Bản web chỉ kiểm tra vị trí khi bạn mở app (nhắc + chạm 1 lần). Tự ghi buổi chạy nền cần bản Android.</p>
        </div>
      </Section>

      <SyncCard />

      <Section title="Dữ liệu trên máy này">
        <div className="card grid gap-2">
          <p className="text-[13px] text-muted">App tự xoá buổi học và khoản trả cũ hơn 6 tháng cho nhẹ máy. Số tiền còn nợ và buổi nợ dạy bù vẫn được giữ. Muốn giữ lại bản cũ thì xuất file sao lưu trước.</p>
          <button className="btn btn-soft" onClick={exportJSON}><Download className="h-4 w-4" /> Xuất file sao lưu</button>
          <button className="btn btn-soft" onClick={() => file.current?.click()}><Upload className="h-4 w-4" /> Nhập từ file sao lưu</button>
          <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = ''
            if (!f || !(await confirm({ title: 'Nhập dữ liệu?', text: 'Dữ liệu hiện tại sẽ bị thay bằng file sao lưu.', ok: 'Nhập', danger: true }))) return
            try { await importJSON(f); toast('Đã nhập dữ liệu') } catch (err) { toast((err as Error).message, 'err') }
          }} />
          <button className="btn btn-ghost" onClick={async () => {
            if (db.families.length && !(await confirm({ title: 'Thay bằng dữ liệu mẫu?', text: 'Dữ liệu hiện tại sẽ bị xoá.', ok: 'Tạo dữ liệu mẫu', danger: true }))) return
            seedDemo(); toast('Đã tạo dữ liệu mẫu')
          }}><Sparkles className="h-4 w-4" /> Tạo dữ liệu mẫu</button>
          <button className="btn btn-danger" onClick={async () => {
            if (await confirm({ title: 'Xoá toàn bộ dữ liệu?', text: 'Không khôi phục được. Nên xuất file sao lưu trước.', ok: 'Xoá hết', danger: true })) { resetAll(); toast('Đã xoá') }
          }}><RotateCcw className="h-4 w-4" /> Xoá toàn bộ dữ liệu</button>
        </div>
      </Section>
      <p className="pb-4 text-center text-[12px] text-muted">Pinlesson MVP 0.1 · dữ liệu chỉ nằm trên trình duyệt này</p>
    </Screen>
  )
}
