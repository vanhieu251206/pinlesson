import { useState } from 'react'
import { Copy, Share } from 'lucide-react'
import { dismissLogoNotice, needLogoNotice } from '@/lib/logoNotice'
import { Sheet, useToast } from '@/components/ui'

/** Báo 1 lần (iPhone/iPad đã cài từ trước): xoá icon cũ rồi thêm lại để có logo mới */
export function LogoNotice() {
  const toast = useToast()
  const [open, setOpen] = useState(needLogoNotice)
  const link = location.origin + import.meta.env.BASE_URL
  const done = () => { dismissLogoNotice(); setOpen(false) }
  return (
    <Sheet opened={open} onClose={() => setOpen(false)} title="Pinlesson có logo mới 🦉">
      <div className="space-y-3 text-[15px]" data-testid="logo-notice">
        <img src={import.meta.env.BASE_URL + 'icon-192.png'} alt="" className="mx-auto h-20 w-20 rounded-[20px] shadow-lg" />
        <p>iPhone không tự đổi icon ngoài màn hình chính. Muốn có logo mới, bạn cài lại theo 3 bước:</p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li><b>Chép link app</b> (nút bên dưới), để lát mở lại.</li>
          <li>Nhấn giữ icon Pinlesson ngoài màn hình chính → <b>Xoá ứng dụng</b> → <b>Xoá khỏi Màn hình chính</b>.</li>
          <li>Mở <b>Safari</b>, dán link → nút <Share className="inline h-4 w-4 -translate-y-px text-primary" /> <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>.</li>
        </ol>
        <p className="rounded-xl bg-primary/[.07] p-3 text-[14px]">Dữ liệu vẫn còn nguyên vì đã lưu trên mây. Cài lại xong chỉ cần <b>đăng nhập lại</b>, rồi vào <b>Cài đặt → Nhắc buổi dạy</b> bật lại nhắc.</p>
        <button className="btn btn-soft w-full" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Đã chép link ' + link, 'ok'), () => toast(link))}>
          <Copy className="h-4 w-4" /> Chép link app
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-ghost" onClick={() => setOpen(false)}>Để lần sau</button>
          <button className="btn btn-primary" onClick={done}>Đã hiểu</button>
        </div>
      </div>
    </Sheet>
  )
}
