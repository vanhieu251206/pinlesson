import { useSyncExternalStore } from 'react'

/**
 * Nền tảng: CHỈ dùng cho những thứ khác nhau thật giữa các hệ điều hành (cách cài app, ghi số liệu).
 * Bố cục thì đổi theo độ rộng màn hình (sm/lg của Tailwind), cách bấm thì theo loại con trỏ (chuột/ngón tay).
 */
export type Platform = 'ios' | 'android' | 'desktop'

export function platform(): Platform {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent
  if (/Android/i.test(ua)) return 'android'
  // iPadOS báo là "Macintosh" nhưng có màn cảm ứng
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  return 'desktop'
}

/** Đang mở dạng app đã cài (từ icon màn hình chính) */
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** Gắn nhãn nền tảng lên <html> để CSS có thể chỉnh nhỏ theo nền tảng nếu cần */
export function markPlatform() {
  const el = document.documentElement
  el.dataset.platform = platform()
  el.dataset.standalone = String(isStandalone())
}

/* ---------- Cài app: Android/Chrome máy tính có hộp thoại cài thật; iPhone phải hướng dẫn tay ---------- */

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let deferred: InstallEvent | null = null
let installed = false
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; emit() })
  addEventListener('appinstalled', () => { deferred = null; installed = true; emit() })
}

/** 'prompt' = bấm là hiện hộp thoại cài; 'ios' = cần hướng dẫn Thêm vào MH chính; null = đã cài hoặc không hỗ trợ */
export function useInstall(): 'prompt' | 'ios' | null {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, () => {
    if (installed || isStandalone()) return null
    if (deferred) return 'prompt'
    return platform() === 'ios' ? 'ios' : null
  })
}

export async function promptInstall() {
  if (!deferred) return false
  await deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null
  emit()
  return outcome === 'accepted'
}
