import { useState, type ReactNode } from 'react'
import { Download, EllipsisVertical, Menu, MonitorDown, MoreHorizontal, PlusSquare, Share } from 'lucide-react'
import { type Platform, browser, platform, promptInstall, useInstall } from '@/lib/device'
import { Segmented, Sheet } from '@/components/ui'

const I = ({ children }: { children: ReactNode }) => <span className="mx-0.5 inline-flex -translate-y-px items-center align-middle text-primary [&>svg]:h-[18px] [&>svg]:w-[18px]">{children}</span>

/** Dòng gợi ý nhẹ trong Cài đặt: chỉ hiện khi chưa cài, không nhắc ở nơi khác */
export function InstallCard() {
  const mode = useInstall()
  const [guide, setGuide] = useState(false)
  if (!mode) return null
  const desk = platform() === 'desktop'
  return (
    <>
      <button className="card flex w-full items-center gap-3 text-left" data-testid="install-card" onClick={() => (mode === 'prompt' ? promptInstall() : setGuide(true))}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Download className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{desk ? 'Cài lên máy tính' : 'Thêm ra màn hình chính'}</span>
          <span className="block text-[13px] text-muted">Nếu muốn mở nhanh bằng icon như app thật</span>
        </span>
        <span className="text-[14px] font-semibold text-primary">{mode === 'prompt' ? 'Cài' : 'Xem cách'}</span>
      </button>
      {mode === 'prompt' && <button className="-mt-3 w-full text-center text-[13px] text-muted underline" onClick={() => setGuide(true)}>Cách cài trên thiết bị khác</button>}
      <InstallGuide opened={guide} onClose={() => setGuide(false)} />
    </>
  )
}

/** Hướng dẫn cài theo từng thiết bị, mở sẵn đúng thiết bị + trình duyệt đang dùng */
export function InstallGuide({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Platform>(platform())
  const br = browser()
  const here = tab === platform()
  return (
    <Sheet opened={opened} onClose={onClose} title="Thêm Pinlesson ra màn hình chính">
      <div className="space-y-4 pb-2">
        <p className="text-[14px] text-muted">Không bắt buộc, dùng trên trình duyệt vẫn đủ tính năng. Thêm ra màn hình chính thì mở nhanh hơn, toàn màn hình như app.</p>
        <Segmented label="Thiết bị" value={tab} onChange={setTab} options={[{ v: 'ios', label: 'iPhone / iPad' }, { v: 'android', label: 'Android' }, { v: 'desktop', label: 'Máy tính' }]} />
        {here && br === 'inapp' && (
          <Note>Link đang mở bên trong Zalo, Threads hoặc Facebook. Bắt đầu từ <b>bước 1</b> để mở bằng {tab === 'ios' ? 'Safari' : 'Chrome'} nhé.</Note>
        )}
        {tab === 'ios' && <>
          <Steps items={[
            <>Mở link bằng <b>Safari</b>. Nếu đang ở trong Zalo, Threads, Facebook: bấm <I><MoreHorizontal /></I> rồi chọn <b>Mở bằng Safari</b> (hoặc "Mở trong trình duyệt")</>,
            <>Bấm nút <b>Chia sẻ</b> <I><Share /></I> ở thanh dưới cùng (iPad: góc trên bên phải)</>,
            <>Kéo xuống, chọn <b>Thêm vào MH chính</b> <I><PlusSquare /></I></>,
            <>Bấm <b>Thêm</b> ở góc trên. Icon Pinlesson sẽ xuất hiện ngoài màn hình chính</>,
          ]} />
          <Note>Dùng <b>Chrome trên iPhone</b> (iOS 16.4 trở lên) cũng được: bấm <I><Share /></I> ở thanh địa chỉ → <b>Thêm vào MH chính</b>.</Note>
        </>}
        {tab === 'android' && <>
          {here && br === 'samsung' ? (
            <Steps items={[
              <>Bấm nút <I><Menu /></I> ở thanh dưới cùng của Samsung Internet</>,
              <>Chọn <b>Thêm trang vào</b> → <b>Màn hình chính</b></>,
              <>Bấm <b>Thêm</b>. Icon Pinlesson sẽ xuất hiện ngoài màn hình chính</>,
            ]} />
          ) : (
            <Steps items={[
              <>Mở link bằng <b>Chrome</b>. Nếu đang ở trong Zalo, Threads, Facebook: bấm <I><EllipsisVertical /></I> rồi chọn <b>Mở bằng trình duyệt</b> (hoặc "Mở trong Chrome")</>,
              <>Bấm <I><EllipsisVertical /></I> ở góc trên bên phải của Chrome</>,
              <>Chọn <b>Thêm vào màn hình chính</b> hoặc <b>Cài đặt ứng dụng</b></>,
              <>Bấm <b>Cài đặt</b>. Icon Pinlesson sẽ xuất hiện ngoài màn hình chính và trong danh sách app</>,
            ]} />
          )}
          {!(here && br === 'samsung') && <Note>Dùng <b>Samsung Internet</b>: bấm <I><Menu /></I> → <b>Thêm trang vào</b> → <b>Màn hình chính</b>.</Note>}
          <Note>Có thể Chrome tự hiện thanh <b>"Thêm Pinlesson vào màn hình chính"</b> ở dưới cùng, bấm vào là xong.</Note>
        </>}
        {tab === 'desktop' && <>
          <Steps items={[
            <>Mở link bằng <b>Chrome</b> hoặc <b>Edge</b></>,
            <>Bấm biểu tượng cài đặt <I><MonitorDown /></I> ở cuối thanh địa chỉ</>,
            <>Bấm <b>Cài đặt</b>. Pinlesson mở thành cửa sổ riêng, có icon ở thanh tác vụ (Windows) hoặc Dock (Mac)</>,
          ]} />
          <Note>Không thấy biểu tượng? Chrome: <I><EllipsisVertical /></I> → <b>Truyền, lưu và chia sẻ</b> → <b>Cài đặt trang dưới dạng ứng dụng</b>. Edge: <I><MoreHorizontal /></I> → <b>Ứng dụng</b> → <b>Cài đặt trang web này dưới dạng ứng dụng</b>.</Note>
          <Note><b>Safari trên Mac</b> (macOS 14 trở lên): menu <b>Tệp</b> → <b>Thêm vào Dock</b>. <b>Firefox</b> chưa hỗ trợ cài, hãy dùng Chrome hoặc Edge.</Note>
        </>}
        <button className="btn btn-ghost w-full" onClick={onClose}>Đóng</button>
      </div>
    </Sheet>
  )
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-3.5 text-[15px] leading-relaxed">
      {items.map((x, i) => (
        <li key={i} className="flex gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[14px] font-bold text-white">{i + 1}</span>
          <span className="pt-0.5">{x}</span>
        </li>
      ))}
    </ol>
  )
}

const Note = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-black/[.04] p-3 text-[13px] leading-relaxed text-muted dark:bg-white/[.06]">{children}</p>
