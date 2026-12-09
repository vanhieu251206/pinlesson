import { useState } from 'react'
import { Download, PlusSquare, Share, X } from 'lucide-react'
import { platform, promptInstall, useInstall } from '@/lib/device'
import { Sheet } from '@/components/ui'

const DISMISS = 'pinlesson.installDismissed'

/** Gợi ý cài app ra màn hình chính. compact = banner nhỏ ở trang Hôm nay (tắt được) */
export function InstallCard({ compact }: { compact?: boolean }) {
  const mode = useInstall()
  const [guide, setGuide] = useState(false)
  const [hidden, setHidden] = useState(() => compact && localStorage.getItem(DISMISS) === '1')
  if (!mode || hidden) return null
  const desk = platform() === 'desktop'
  const act = () => (mode === 'prompt' ? promptInstall() : setGuide(true))

  return (
    <>
      <div className="card flex items-center gap-3" data-testid="install-card">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Download className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{desk ? 'Cài Pinlesson lên máy tính' : 'Cài app ra màn hình chính'}</div>
          <div className="text-[13px] text-muted">Mở nhanh như app thật, toàn màn hình</div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={act}>{mode === 'prompt' ? 'Cài' : 'Xem cách'}</button>
        {compact && <button aria-label="Ẩn gợi ý" className="-mr-1 rounded-full p-1.5 text-muted" onClick={() => { localStorage.setItem(DISMISS, '1'); setHidden(true) }}><X className="h-4 w-4" /></button>}
      </div>
      <Sheet opened={guide} onClose={() => setGuide(false)} title="Thêm vào màn hình chính">
        <ol className="space-y-4 pb-2 text-[15px]">
          <Step n={1}>Mở trang này bằng <b>Safari</b> (nếu đang ở trong Zalo, Threads… thì bấm ⋯ → Mở bằng Safari)</Step>
          <Step n={2}>Bấm nút <b>Chia sẻ</b> <Share className="mx-0.5 inline h-5 w-5 -translate-y-0.5 text-primary" /> ở thanh dưới (hoặc trên) của Safari</Step>
          <Step n={3}>Kéo xuống, chọn <b>Thêm vào MH chính</b> <PlusSquare className="mx-0.5 inline h-5 w-5 -translate-y-0.5 text-primary" /></Step>
          <Step n={4}>Bấm <b>Thêm</b>. Từ giờ mở Pinlesson bằng icon ngoài màn hình chính</Step>
        </ol>
        <button className="btn btn-primary mt-3 w-full" onClick={() => setGuide(false)}>Đã hiểu</button>
      </Sheet>
    </>
  )
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[14px] font-bold text-white">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  )
}
