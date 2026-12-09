import { type ReactNode, useEffect } from 'react'
import { CalendarCheck, LoaderCircle, QrCode, UsersRound } from 'lucide-react'
import { useSync } from '@/data/sync'
import { isConfigured } from '@/lib/supabase'
import { LoginForm } from '@/components/SyncCard'
import { track } from '@/lib/track'

/** Bỏ qua màn đăng nhập khi chạy E2E (Playwright), trừ khi URL có ?gate để chụp/kiểm tra màn này */
const skipGate = () => !isConfigured || (navigator.webdriver && !location.search.includes('gate'))

/** Bắt buộc đăng nhập trước khi dùng app: dữ liệu luôn có bản trên mây, không sợ Safari tự xoá */
export function AuthGate({ children }: { children: ReactNode }) {
  const s = useSync()
  if (skipGate() || s.userId) return <>{children}</>
  if (!s.ready) return (
    <div className="flex h-full items-center justify-center bg-[var(--bg)]"><LoaderCircle className="h-7 w-7 animate-spin text-primary" /></div>
  )
  return <Welcome />
}

const POINTS = [
  { icon: <CalendarCheck className="h-5 w-5" />, text: 'Lịch dạy từng nhà, chạm 1 cái là chốt buổi' },
  { icon: <UsersRound className="h-5 w-5" />, text: 'Nhà 2 bé, bé nghỉ, dạy bù: tự tính đúng tiền' },
  { icon: <QrCode className="h-5 w-5" />, text: 'Phiếu học phí có mã QR, gửi Zalo cho phụ huynh' },
]

function Welcome() {
  useEffect(() => track('gate'), [])
  const base = import.meta.env.BASE_URL
  return (
    <div className="h-full overflow-y-auto bg-[var(--bg)]" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <main className="mx-auto flex min-h-full max-w-md flex-col justify-center px-6 py-10">
        <img src={base + 'icon-192.png'} alt="" className="mx-auto h-20 w-20 rounded-[22px] shadow-lg shadow-primary/20" />
        <h1 className="mt-5 text-center text-[30px] leading-tight font-bold">Pinlesson</h1>
        <p className="mt-1 text-center text-[16px] text-muted">Sổ ghi buổi dạy và học phí cho gia sư dạy kèm</p>

        <ul className="mt-8 space-y-3">
          {POINTS.map((p) => (
            <li key={p.text} className="flex items-center gap-3 text-[15px]">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{p.icon}</span>
              {p.text}
            </li>
          ))}
        </ul>

        <div className="mt-9"><LoginForm /></div>
        <p className="mt-6 text-center text-[12px] text-muted">
          Miễn phí. Dữ liệu được lưu an toàn trên mây, đổi máy không mất.<br />
          <a href={base + 'privacy.html'} className="underline">Chính sách quyền riêng tư</a>
        </p>
      </main>
    </div>
  )
}
