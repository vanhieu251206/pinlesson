// phải nạp đầu tiên: xem kho lưu trữ có dữ liệu cũ không, trước khi app ghi gì vào
import '@/lib/logoNotice'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from '@/App'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import './styles.css'

// Kiểm tra bản mới mỗi khi quay lại app (từ nền / vuốt reload) và mỗi 30 phút,
// có bản mới thì autoUpdate tự tải lại trang → không cần tắt hẳn app mở lại
if (import.meta.env.PROD) registerSW({
  immediate: true,
  onRegisteredSW(_url, r) {
    if (!r) return
    const check = () => { if (navigator.onLine) r.update().catch(() => {}) }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
    addEventListener('focus', check)
    setInterval(check, 30 * 60000)
  },
})
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
