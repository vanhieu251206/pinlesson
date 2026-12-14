import { useState } from 'react'
import { Megaphone, X } from 'lucide-react'
import { type Banner as B, bannerVisible, dismissBanner, useConfig } from '@/lib/config'
import { today } from '@/lib/date'

// [nền khung, màu icon + link]
const TONE: Record<B['tone'], [string, string]> = {
  info: ['bg-primary/[.08]', 'text-primary'],
  ok: ['bg-emerald-500/10', 'text-emerald-700 dark:text-emerald-400'],
  warn: ['bg-amber-500/12', 'text-amber-700 dark:text-amber-400'],
}

/** Giao diện banner, dùng chung cho màn Hôm nay và bản xem trước trong Admin */
export function BannerView({ b, onClose }: { b: B; onClose?: () => void }) {
  const ext = /^https?:\/\//.test(b.link)
  const link = ext || b.link.startsWith('#/') ? b.link : '' // chặn javascript:… và link lạ
  const [bg, fg] = TONE[b.tone] ?? TONE.info
  return (
    <div className={'nudge flex items-start gap-3 rounded-2xl p-3.5 ' + bg} data-testid="banner">
      <Megaphone className={'mt-0.5 h-5 w-5 shrink-0 ' + fg} />
      <div className="min-w-0 flex-1 text-[14px]">
        <p className="whitespace-pre-line">{b.text}</p>
        {link && <a href={link} target={ext ? '_blank' : undefined} rel="noopener" className={'mt-1 inline-block font-semibold underline ' + fg}>{b.linkLabel || 'Xem thêm'}</a>}
      </div>
      {onClose && <button aria-label="Đóng thông báo" onClick={onClose} className="-m-1 rounded-full p-1 opacity-70 hover:opacity-100"><X className="h-4 w-4" /></button>}
    </div>
  )
}

/** Banner thông báo do Admin bật. Người dùng đóng thì không hiện lại cho đến khi đổi nội dung. */
export function AnnounceBanner() {
  const { banner } = useConfig()
  const [, bump] = useState(0)
  if (!bannerVisible(banner, today())) return null
  return <BannerView b={banner} onClose={() => { dismissBanner(banner); bump((x) => x + 1) }} />
}
