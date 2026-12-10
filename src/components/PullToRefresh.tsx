import { useEffect, useState } from 'react'
import { RotateCw } from 'lucide-react'

const THRESHOLD = 70 // px kéo (sau khi giảm lực) để tải lại
const MAX = 110

/** iOS Safari (tab trình duyệt, không phải app ngoài màn hình chính) đã có sẵn kéo để tải lại */
function hasNativePull() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  return ios && !standalone
}

/** Phần tử (hoặc cha của nó) đang cuộn dở / nằm trong sheet → không bắt cử chỉ kéo */
function blocked(t: EventTarget | null) {
  for (let el = t as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    if (el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true') return true
    if (el.scrollTop > 0) return true
  }
  return false
}

/**
 * Kéo xuống ở đầu trang để tải lại, như app thật.
 * App mở từ màn hình chính (PWA) không có thanh trình duyệt nên không có cử chỉ này sẵn.
 * Tải lại cũng kiểm tra bản cập nhật mới của app trước.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (hasNativePull()) return
    let startY = -1
    let d = 0
    const onStart = (e: TouchEvent) => {
      startY = e.touches.length === 1 && window.scrollY <= 0 && !blocked(e.target) ? e.touches[0].clientY : -1
      d = 0
    }
    const onMove = (e: TouchEvent) => {
      if (startY < 0) return
      const dy = e.touches[0].clientY - startY
      if (dy <= 0 || window.scrollY > 0) { d = 0; setPull(0); return }
      d = Math.min(MAX, dy * 0.5) // lực cản như iOS
      setPull(d)
    }
    const onEnd = async () => {
      if (startY < 0) return
      startY = -1
      if (d < THRESHOLD) { setPull(0); return }
      setBusy(true)
      setPull(THRESHOLD)
      try {
        const reg = await navigator.serviceWorker?.getRegistration()
        await Promise.race([reg?.update(), new Promise((r) => setTimeout(r, 1500))])
      } catch { /* mất mạng: vẫn tải lại từ bộ nhớ đệm */ }
      location.reload()
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  if (pull <= 0 && !busy) return null
  const ready = pull >= THRESHOLD
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 z-50 flex justify-center"
      style={{ top: `calc(env(safe-area-inset-top) + ${pull - 36}px)`, transition: busy || pull === 0 ? 'top .2s' : undefined }}>
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--card)] shadow-md ring-1 ring-black/5 dark:ring-white/10">
        <RotateCw className={'h-[18px] w-[18px] ' + (ready ? 'text-primary ' : 'text-muted ') + (busy ? 'animate-spin' : '')}
          style={busy ? undefined : { transform: `rotate(${(pull / THRESHOLD) * 270}deg)` }} />
        <span className="sr-only">{busy ? 'Đang tải lại' : ready ? 'Thả tay để tải lại' : 'Kéo xuống để tải lại'}</span>
      </span>
    </div>
  )
}
