import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { App as KonstaApp } from 'konsta/react'
import { CalendarDays, House, Receipt, Settings as Cog, UsersRound } from 'lucide-react'
import { ensureSessions } from '@/data/store'
import { today } from '@/lib/date'
import { startSync } from '@/data/sync'
import { AuthGate } from '@/components/Welcome'
import { Split } from '@/components/Split'
import { markPlatform } from '@/lib/device'
import { DialogProvider, ToastProvider } from '@/components/ui'
import Today from '@/pages/Today'

/*
 * Tách code theo trang: lúc mở app chỉ nạp trang Hôm nay, các trang khác tải ngầm khi máy rảnh (usePrefetch)
 * nên chuyển tab vẫn tức thì. Service worker vẫn cache đủ mọi trang để chạy offline.
 */
const load = {
  Schedule: () => import('@/pages/Schedule'),
  Families: () => import('@/pages/Families'),
  FamilyForm: () => import('@/pages/FamilyForm'),
  FamilyPage: () => import('@/pages/FamilyPage'),
  Billing: () => import('@/pages/Billing'),
  Statement: () => import('@/pages/Statement'),
  Settings: () => import('@/pages/Settings'),
  Stats: () => import('@/pages/Stats'),
  Report: () => import('@/pages/Report'),
}
const Schedule = lazy(load.Schedule)
const Families = lazy(load.Families)
const FamilyForm = lazy(load.FamilyForm)
const FamilyPage = lazy(load.FamilyPage)
const Billing = lazy(load.Billing)
const Statement = lazy(load.Statement)
const Settings = lazy(load.Settings)
const Stats = lazy(load.Stats)
const Report = lazy(load.Report)
// trang quản trị: chỉ chủ app dùng, không tải trước
const Admin = lazy(() => import('@/pages/Admin'))

function usePrefetch() {
  useEffect(() => {
    const run = () => { for (const f of Object.values(load)) f().catch(() => {}) }
    if ('requestIdleCallback' in window) { const id = requestIdleCallback(run, { timeout: 3000 }); return () => cancelIdleCallback(id) }
    const id = setTimeout(run, 1500)
    return () => clearTimeout(id)
  }, [])
}
import { trackOpen } from '@/lib/track'
import { loadConfig } from '@/lib/config'
import { LogoNotice } from '@/components/LogoNotice'
import { PullToRefresh } from '@/components/PullToRefresh'

const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)

function useSystemDark() {
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.classList.toggle('dark', mq.matches)
      document.documentElement.style.colorScheme = mq.matches ? 'dark' : 'light'
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])
}

/** Chạm thông báo khi app đang mở: service worker (public/push-sw.js) báo chuyển tới đúng buổi */
function useOpenFromPush() {
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return
    const on = (e: MessageEvent) => { if (e.data?.type === 'pinlesson-open' && typeof e.data.hash === 'string') location.hash = e.data.hash }
    sw.addEventListener('message', on)
    return () => sw.removeEventListener('message', on)
  }, [])
}

/** Sinh buổi theo lịch khi mở app và khi quay lại app (qua ngày mới) */
function useEnsureSessions() {
  useEffect(() => {
    let day = today()
    ensureSessions()
    // quay lại app: chỉ sinh buổi / dọn dữ liệu khi đã qua ngày mới (đổi lịch thì actions tự sinh lại)
    const onVis = () => {
      if (document.visibilityState !== 'visible' || today() === day) return
      day = today()
      ensureSessions()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
}

const TABS: { path: string; label: string; icon: ReactNode; match: (p: string) => boolean }[] = [
  { path: '/', label: 'Hôm nay', icon: <House />, match: (p) => p === '/' || p.startsWith('/stats') },
  { path: '/schedule', label: 'Lịch', icon: <CalendarDays />, match: (p) => p.startsWith('/schedule') },
  { path: '/families', label: 'Học sinh', icon: <UsersRound />, match: (p) => p.startsWith('/famil') || p.startsWith('/report') },
  { path: '/billing', label: 'Học phí', icon: <Receipt />, match: (p) => p.startsWith('/billing') },
  { path: '/settings', label: 'Cài đặt', icon: <Cog />, match: (p) => p.startsWith('/settings') },
]

/**
 * Điều hướng theo độ rộng màn hình (Material 3 window size classes):
 * điện thoại: tab dưới đáy · máy tính bảng: thanh dọc (rail) · máy tính ≥ 1024px: menu cạnh trái có chữ
 */
function Nav() {
  const { pathname } = useLocation()
  const nav = useNavigate()
  const base = import.meta.env.BASE_URL
  return (
    <>
      <nav aria-label="Điều hướng" className="fixed inset-x-0 bottom-0 z-30 border-t border-black/[.07] bg-white/95 backdrop-blur-xl sm:hidden dark:border-white/10 dark:bg-neutral-950/90"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 8px)' }}>
        <div className="mx-auto grid max-w-xl grid-cols-5 px-1 pt-2">
          {TABS.map((t) => {
            const on = t.match(pathname)
            return (
              <button key={t.path} onClick={() => nav(t.path)} aria-current={on ? 'page' : undefined}
                className={'flex flex-col items-center gap-0.5 text-[11px] ' + (on ? 'font-semibold text-primary' : 'text-black/55 dark:text-white/55')}>
                <span className={'flex h-8 w-14 items-center justify-center rounded-full [&>svg]:h-[22px] [&>svg]:w-[22px] ' + (on ? 'bg-primary/12' : '')}>{t.icon}</span>
                {t.label}
              </button>
            )
          })}
        </div>
      </nav>
      <nav aria-label="Điều hướng" className="fixed inset-y-0 left-0 z-30 hidden w-20 flex-col items-center gap-2 border-r border-black/[.07] bg-[var(--card)] pt-5 sm:flex lg:w-60 lg:items-stretch lg:px-3 dark:border-white/10"
        style={{ paddingTop: 'calc(env(safe-area-inset-top) + 20px)' }}>
        <div className="mb-4 flex items-center gap-2.5 lg:px-2">
          <img src={base + 'icon-192.png'} alt="" className="h-9 w-9 rounded-[10px]" />
          <span className="hidden text-[18px] font-bold lg:inline">Pinlesson</span>
        </div>
        {TABS.map((t) => {
          const on = t.match(pathname)
          return (
            <button key={t.path} onClick={() => nav(t.path)} aria-current={on ? 'page' : undefined} title={t.label}
              className={'group flex flex-col items-center gap-1 text-[12px] lg:flex-row lg:gap-3 lg:rounded-full lg:px-4 lg:py-2.5 lg:text-[15px] '
                + (on ? 'font-semibold text-primary lg:bg-primary/10' : 'text-black/60 hover:text-black lg:hover:bg-black/[.04] dark:text-white/60 dark:hover:text-white lg:dark:hover:bg-white/[.06]')}>
              <span className={'flex h-8 w-14 items-center justify-center rounded-full transition [&>svg]:h-[22px] [&>svg]:w-[22px] lg:h-auto lg:w-auto '
                + (on ? 'bg-primary/12 lg:bg-transparent' : 'group-hover:bg-black/[.05] lg:group-hover:bg-transparent dark:group-hover:bg-white/10')}>{t.icon}</span>
              {t.label}
            </button>
          )
        })}
      </nav>
    </>
  )
}

const families = <Families />
const billing = <Billing />

function Shell() {
  useEnsureSessions()
  useOpenFromPush()
  usePrefetch()
  return (
    <>
    <LogoNotice />
    <div className="h-full overflow-y-auto bg-[var(--bg)] sm:pl-20 lg:pl-60">
      <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/schedule" element={<Schedule />} />
        <Route path="/families" element={<Split list={families} empty="Chọn một nhà học sinh" />} />
        <Route path="/family/new" element={<FamilyForm />} />
        <Route path="/family/:fid" element={<Split list={families} detail={<FamilyPage />} empty="" />} />
        <Route path="/family/:fid/edit" element={<FamilyForm />} />
        <Route path="/billing" element={<Split list={billing} empty="Chọn một nhà để xem phiếu học phí" />} />
        <Route path="/billing/:fid/:month" element={<Split list={billing} detail={<Statement />} empty="" />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/stats" element={<Stats />} />
        <Route path="/report/:sid/:month" element={<Report />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      <Nav />
      <PullToRefresh />
    </div>
    </>
  )
}

markPlatform()
startSync()
trackOpen()
loadConfig()

export default function App() {
  useSystemDark()
  return (
    <KonstaApp theme={isApple() ? 'ios' : 'material'} safeAreas dark>
      <ToastProvider>
        <DialogProvider>
          <AuthGate><HashRouter><Shell /></HashRouter></AuthGate>
        </DialogProvider>
      </ToastProvider>
    </KonstaApp>
  )
}
