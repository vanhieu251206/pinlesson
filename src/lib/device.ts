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

export type Browser = 'safari' | 'chrome' | 'edge' | 'samsung' | 'firefox' | 'inapp' | 'other'
/** Trình duyệt đang dùng (để hướng dẫn cài đúng chỗ bấm) */
export function browser(): Browser {
  if (typeof navigator === 'undefined') return 'other'
  const ua = navigator.userAgent
  if (/Barcelona|FBAN|FBAV|FB_IAB|Instagram|Zalo|Line\/|TikTok|musical_ly|Messenger|; wv\)/i.test(ua)) return 'inapp'
  if (/SamsungBrowser/i.test(ua)) return 'samsung'
  if (/EdgA?\/|EdgiOS/i.test(ua)) return 'edge'
  if (/Firefox|FxiOS/i.test(ua)) return 'firefox'
  if (/Chrome|CriOS|Chromium/i.test(ua)) return 'chrome'
  if (/Safari/i.test(ua)) return 'safari'
  return 'other'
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

/** 'prompt' = trình duyệt có hộp thoại cài 1 chạm; 'guide' = cần hướng dẫn tay; null = đang mở dạng app đã cài */
export function useInstall(): 'prompt' | 'guide' | null {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, () => {
    if (installed || isStandalone()) return null
    return deferred ? 'prompt' : 'guide'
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
