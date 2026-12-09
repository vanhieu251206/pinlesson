import { useEffect, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { App as KonstaApp } from 'konsta/react'
import { CalendarDays, House, Receipt, Settings as Cog, UsersRound } from 'lucide-react'
import { ensureSessions } from '@/data/store'
import { startSync } from '@/data/sync'
import { AuthGate } from '@/components/Welcome'
import { DialogProvider, ToastProvider } from '@/components/ui'
import Today from '@/pages/Today'
import Schedule from '@/pages/Schedule'
import Families from '@/pages/Families'
import FamilyForm from '@/pages/FamilyForm'
import FamilyPage from '@/pages/FamilyPage'
import Billing from '@/pages/Billing'
import Statement from '@/pages/Statement'
import Settings from '@/pages/Settings'
import Stats from '@/pages/Stats'
import Report from '@/pages/Report'
import Admin from '@/pages/Admin'
import { trackOpen } from '@/lib/track'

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

/** Sinh buổi theo lịch khi mở app và khi quay lại app (qua ngày mới) */
function useEnsureSessions() {
  useEffect(() => {
    ensureSessions()
    const onVis = () => document.visibilityState === 'visible' && ensureSessions()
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

function Tabbar() {
  const { pathname } = useLocation()
  const nav = useNavigate()
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-black/[.07] bg-white/95 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-950/90"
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
  )
}

function Shell() {
  useEnsureSessions()
  return (
    <div className="h-full overflow-y-auto bg-[var(--bg)]">
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/schedule" element={<Schedule />} />
        <Route path="/families" element={<Families />} />
        <Route path="/family/new" element={<FamilyForm />} />
        <Route path="/family/:fid" element={<FamilyPage />} />
        <Route path="/family/:fid/edit" element={<FamilyForm />} />
        <Route path="/billing" element={<Billing />} />
        <Route path="/billing/:fid/:month" element={<Statement />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/stats" element={<Stats />} />
        <Route path="/report/:sid/:month" element={<Report />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Tabbar />
    </div>
  )
}

startSync()
trackOpen()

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
