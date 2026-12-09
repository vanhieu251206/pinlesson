/**
 * Đổi logo (12/2026): iPhone/iPad KHÔNG tự cập nhật icon ngoài màn hình chính của web app đã cài,
 * phải xoá icon rồi thêm lại. Báo 1 lần cho đúng người cài TỪ TRƯỚC khi đổi logo.
 * Android/máy tính tự cập nhật icon nên không báo.
 *
 * Phân biệt "cài từ trước" và "mới cài": app đã cài trên iOS có kho lưu trữ riêng; nếu lúc mở bản này
 * kho đã có dữ liệu Pinlesson cũ thì là cài từ trước. Phải chạy trước khi app ghi gì vào kho
 * (main.tsx import file này đầu tiên).
 */
import { isStandalone, platform } from '@/lib/device'

const KEY = 'pinlesson.logo2'

export const needLogoNotice: boolean = (() => {
  try {
    if (typeof window === 'undefined' || platform() !== 'ios' || !isStandalone()) return false
    const v = localStorage.getItem(KEY)
    if (v === 'done') return false
    if (v === null) {
      const old = Object.keys(localStorage).some((k) => k.startsWith('pinlesson.') && k !== KEY)
      localStorage.setItem(KEY, old ? 'pending' : 'done')
      return old
    }
    return v === 'pending'
  } catch { return false }
})()

export const dismissLogoNotice = () => { try { localStorage.setItem(KEY, 'done') } catch { /* bỏ qua */ } }
