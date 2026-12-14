import { createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import NumberFlow from '@number-flow/react'
import { Dialog, DialogButton, Sheet as KSheet } from 'konsta/react'
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, X } from 'lucide-react'
import { moneyInput, parseMoney } from '@/lib/money'

/** Rung nhẹ khi thao tác quan trọng (Android; iOS bỏ qua) */
export const haptic = (ms = 12) => { try { navigator.vibrate?.(ms) } catch { /* không hỗ trợ */ } }

/* ---------------- Khung trang ---------------- */
/** true khi trang đang nằm trong khung chi tiết của chế độ chia 2 khung (màn rộng) */
export const InSplit = createContext(false)

/** Tiêu đề lớn; khi cuộn xuống thanh tiêu đề thu gọn + có viền */
export function Screen({ title, sub, back, right, children, wide }: { title: ReactNode; sub?: ReactNode; back?: string | true; right?: ReactNode; children: ReactNode; wide?: boolean }) {
  const goBack = useGoBack()
  const nav = useNavigate()
  if (useContext(InSplit)) back = undefined
  const sentinel = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    // tìm khung đang cuộn (trang chính hoặc 1 khung trong chế độ chia đôi)
    let box = sentinel.current?.parentElement ?? null
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement
    const target: HTMLElement | Window = box ?? window
    const top = () => (box ? box.scrollTop : scrollY)
    // có độ trễ (thu nhỏ khi > 56px, phóng lại khi < 8px): tiêu đề co lại làm trang ngắn đi,
    // nếu chỉ dùng 1 ngưỡng thì ở trang vừa đủ dài tiêu đề sẽ giật qua lại liên tục
    const on = () => setStuck((st) => (st ? top() > 8 : top() > 56))
    on()
    target.addEventListener('scroll', on, { passive: true })
    return () => target.removeEventListener('scroll', on)
  }, [])
  return (
    <div className={'mx-auto min-h-full w-full pb-32 sm:pb-12 ' + (wide ? 'max-w-6xl' : 'max-w-xl lg:max-w-2xl')}>
      <div ref={sentinel} className="h-px" />
      <header className={'sticky top-0 z-20 flex items-center gap-1 px-4 pb-2 transition-colors '
        + (stuck ? 'bg-[var(--bg)]/85 shadow-[0_1px_0_rgb(0_0_0/.06)] backdrop-blur-xl dark:shadow-[0_1px_0_rgb(255_255_255/.08)]' : '')}
        style={{ paddingTop: 'calc(env(safe-area-inset-top) + 10px)' }}>
        {back && (
          <button aria-label="Quay lại" onClick={() => (back === true ? goBack() : nav(back))} className="-ml-2 rounded-full p-2 text-primary active:bg-black/5 dark:active:bg-white/10">
            <ChevronLeft className="h-6 w-6" strokeWidth={2.4} />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className={'truncate font-bold tracking-tight transition-all ' + (back || stuck ? 'text-[19px]' : 'text-[28px] leading-tight')}>{title}</h1>
          {sub && !stuck && <div className="truncate text-[14px] text-muted">{sub}</div>}
        </div>
        {right}
      </header>
      <div className="space-y-5 px-4 pt-2">{children}</div>
    </div>
  )
}

export function useGoBack(fallback = '/') {
  const nav = useNavigate()
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) nav(-1)
    else nav(fallback, { replace: true })
  }, [nav, fallback])
}

export const Section = ({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={className}>
    {(title || right) && (
      <div className="mb-2 flex min-h-6 items-center justify-between gap-2 px-1">
        <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">{title}</h2>{right}
      </div>
    )}
    {children}
  </section>
)

/** Một dòng trong danh sách cài đặt: icon + tên + tóm tắt giá trị hiện tại + mũi tên. Đặt trong <div className="list"> */
export const NavRow = ({ icon, label, value, warn, onClick, testId }: { icon: ReactNode; label: ReactNode; value?: ReactNode; warn?: boolean; onClick: () => void; testId?: string }) => (
  <button type="button" onClick={onClick} data-testid={testId} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-black/[.04] dark:active:bg-white/[.06]">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary [&>svg]:h-[18px] [&>svg]:w-[18px]">{icon}</span>
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-medium">{label}</span>
      {value && <span className={'block truncate text-[13px] ' + (warn ? 'text-amber-600 dark:text-amber-400' : 'text-muted')}>{value}</span>}
    </span>
    <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
  </button>
)

/** Nút chữ nhỏ ở góc phải tiêu đề mục */
export const LinkBtn = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button onClick={onClick} className="flex items-center gap-1 rounded-full px-2 py-1 text-[14px] font-semibold text-primary active:bg-primary/10">{children}</button>
)

export function Empty({ icon, title, text, children }: { icon: ReactNode; title?: string; text: string; children?: ReactNode }) {
  return (
    <div className="fade-up flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 text-primary [&>svg]:h-10 [&>svg]:w-10 [&>svg]:stroke-[1.5]">{icon}</div>
      {title && <h2 className="mb-1 text-[18px] font-semibold">{title}</h2>}
      <p className="max-w-xs text-[15px] text-muted">{text}</p>
      {children}
    </div>
  )
}

/** Nhãn trạng thái nhỏ */
export function Badge({ tone = 'gray', children }: { tone?: 'gray' | 'green' | 'amber' | 'red' | 'blue'; children: ReactNode }) {
  const c = {
    gray: 'bg-black/[.06] text-black/60 dark:bg-white/10 dark:text-white/60', green: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
    amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-400', red: 'bg-red-500/12 text-red-600 dark:text-red-400', blue: 'bg-primary/12 text-primary',
  }[tone]
  return <span className={'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap ' + c}>{children}</span>
}

/* ---------------- Avatar ---------------- */
// Đủ đậm để chữ trắng trên ô lịch và chữ màu trên nền nhạt đạt tương phản ≥ 4.5:1
const COLORS = ['#0e5a72', '#047857', '#b45309', '#be185d', '#6d28d9', '#1d4ed8', '#4d7c0f', '#a21caf']
export function colorOf(s: string) {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]
}
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const w = name.trim().split(/\s+/)
  const initials = (w[w.length - 1]?.[0] || '?').toUpperCase()
  const c = colorOf(name)
  return (
    <div className="flex shrink-0 items-center justify-center rounded-full font-semibold select-none"
      style={{ width: size, height: size, fontSize: size * 0.42, background: c + '1f', color: c }}>
      {initials}
    </div>
  )
}

/* ---------------- Tiền ---------------- */
export function Money({ value, className }: { value: number; className?: string }) {
  return <NumberFlow className={'money tabular ' + (className || '')} value={value} locales="vi-VN" format={{ maximumFractionDigits: 0 }} suffix="đ" />
}

export function MoneyInput({ value, onChange, label, placeholder = '0', id, quick }:
  { value: number; onChange: (n: number) => void; label?: string; placeholder?: string; id?: string; quick?: number[] }) {
  const [text, setText] = useState(moneyInput(value))
  useEffect(() => { if (parseMoney(text) !== value) setText(moneyInput(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <label className="block">
        {label && <span className="lbl">{label}</span>}
        <span className="relative block">
          <input id={id} inputMode="decimal" aria-label={label || placeholder} className="field pr-8 tabular" value={text} placeholder={placeholder}
            onChange={(e) => { setText(e.target.value); onChange(parseMoney(e.target.value)) }}
            onBlur={() => setText(moneyInput(parseMoney(text)))} />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted">đ</span>
        </span>
      </label>
      {quick && quick.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {quick.map((q) => (
            <button key={q} type="button" onClick={() => { onChange(q); setText(moneyInput(q)) }}
              className="rounded-full bg-black/[.05] px-2.5 py-1 text-[13px] font-medium tabular dark:bg-white/10">{new Intl.NumberFormat('vi-VN').format(q)}</button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Nhãn + ô nhập. Chỉ dùng <label> khi bên trong là 1 ô nhập; nhóm nút thì dùng role=group
 *  (label bọc nút sẽ gán nhầm nhãn cho nút đầu tiên). */
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  const single = isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type)
  const id = useId()
  const body = <>{children}{hint && <span className="mt-1 block text-[12px] text-muted">{hint}</span>}</>
  return single
    ? <label className="block"><span className="lbl">{label}</span>{body}</label>
    : <div role="group" aria-labelledby={id}><span id={id} className="lbl">{label}</span>{body}</div>
}

/** Nhóm nút chọn 1 (chip) */
export function Choice<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button type="button" key={String(o.v)} aria-pressed={o.v === value} onClick={() => { haptic(6); onChange(o.v) }} className={'chip ' + (o.v === value ? 'chip-on' : '')}>{o.label}</button>
      ))}
    </div>
  )
}

/** Segmented control (tab trong 1 màn) */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-xl bg-black/[.06] p-1 dark:bg-white/10">
      {options.map((o) => (
        <button key={o.v} role="tab" aria-selected={o.v === value} onClick={() => onChange(o.v)}
          className={'flex-1 rounded-[10px] px-1.5 py-1.5 text-[14px] font-semibold whitespace-nowrap transition '
            + (o.v === value ? 'bg-white text-black shadow-sm dark:bg-neutral-700 dark:text-white' : 'text-muted')}>{o.label}</button>
      ))}
    </div>
  )
}

export function Switch({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => { haptic(6); onChange(!on) }} className="flex w-full items-center gap-3 py-1 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        {sub && <span className="block text-[13px] text-muted">{sub}</span>}
      </span>
      <span className={'relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors ' + (on ? 'bg-primary' : 'bg-black/15 dark:bg-white/20')}>
        <span className={'absolute top-[3px] h-6 w-6 rounded-full bg-white shadow transition-all ' + (on ? 'left-[23px]' : 'left-[3px]')} />
      </span>
    </button>
  )
}

/* ---------------- Bottom sheet ---------------- */
export function Sheet({ opened, onClose, title, children }: { opened: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  const last = useRef<ReactNode>(children)
  if (opened) last.current = children
  // chỉ giữ nội dung trong lúc mở + animation đóng, đóng hẳn thì bỏ khỏi DOM
  const [show, setShow] = useState(opened)
  useEffect(() => {
    if (opened) { setShow(true); return }
    const t = setTimeout(() => setShow(false), 400)
    return () => clearTimeout(t)
  }, [opened])
  useEffect(() => {
    if (!opened) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [opened, onClose])
  // màn rộng (máy tính bảng ngang, máy tính): hộp thoại giữa màn hình thay cho bảng trượt từ dưới lên
  const wide = useMinWidth(640)
  if (wide) return <CenterDialog opened={opened} show={show} onClose={onClose} title={title}>{last.current}</CenterDialog>
  return (
    <KSheet opened={opened} onBackdropClick={onClose} className="pb-safe mx-auto max-w-xl !rounded-t-[28px] !bg-[var(--bg)]">
      <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-black/15 dark:bg-white/20" />
      {show && title && (
        <div className="flex items-center px-4 pt-2 pb-1">
          <span className="w-8" />
          <div className="flex-1 text-center text-[17px] font-semibold">{title}</div>
          <button aria-label="Đóng" onClick={onClose} className="rounded-full bg-black/[.06] p-1.5 dark:bg-white/10"><X className="h-4 w-4" /></button>
        </div>
      )}
      <div inert={!opened} className="max-h-[84vh] overflow-y-auto overscroll-contain px-4 pt-2 pb-6">
        {show && last.current}
      </div>
    </KSheet>
  )
}

function CenterDialog({ opened, show, onClose, title, children }: { opened: boolean; show: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!opened) return
    back.current = document.activeElement as HTMLElement
    const el = panel.current
    const first = el?.querySelector<HTMLElement>('input, select, textarea, button:not([aria-label="Đóng"])')
    ;(first ?? el)?.focus({ preventScroll: true })
    // giữ phím Tab trong hộp thoại
    const onTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el) return
      const f = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent)
      if (!f.length) return
      const a = f[0], z = f[f.length - 1]
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
    }
    addEventListener('keydown', onTab)
    return () => { removeEventListener('keydown', onTab); back.current?.focus?.({ preventScroll: true }) }
  }, [opened])
  if (!show && !opened) return null
  return (
    <div className={'fixed inset-0 z-50 flex items-center justify-center p-6 transition-opacity duration-200 ' + (opened ? 'opacity-100' : 'pointer-events-none opacity-0')}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" tabIndex={-1} inert={!opened}
        className={'relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] bg-[var(--bg)] shadow-2xl outline-none transition duration-200 ' + (opened ? 'scale-100' : 'scale-95')}>
        <div className="flex items-center px-5 pt-4 pb-1">
          <div className="flex-1 text-[18px] font-semibold">{title}</div>
          <button aria-label="Đóng" onClick={onClose} className="rounded-full bg-black/[.06] p-1.5 hover:bg-black/10 dark:bg-white/10"><X className="h-4 w-4" /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pt-2 pb-6">{children}</div>
      </div>
    </div>
  )
}

/* ---------------- Toast (snackbar dưới đáy, có Hoàn tác) ---------------- */
type ToastItem = { id: number; text: string; kind: 'ok' | 'err'; undo?: () => void }
export type ToastFn = (text: string, kind?: 'ok' | 'err', undo?: () => void) => void
const ToastCtx = createContext<ToastFn>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback<ToastFn>((text, kind = 'ok', undo) => {
    const id = Date.now() + Math.random()
    if (kind === 'err') haptic(30)
    setItems((x) => [...x.slice(-1), { id, text, kind, undo }])
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), undo ? 5000 : kind === 'err' ? 4000 : 2600)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-stack pointer-events-none fixed inset-x-0 z-[100] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div key={t.id} role="status"
            className="toast-in pointer-events-auto flex w-full max-w-md items-center gap-2.5 rounded-2xl bg-neutral-900/95 py-3 pr-2 pl-4 text-[15px] font-medium text-white shadow-xl backdrop-blur-xl dark:bg-neutral-800/95">
            {t.kind === 'ok' ? <CircleCheck className="h-5 w-5 shrink-0 text-emerald-400" /> : <CircleAlert className="h-5 w-5 shrink-0 text-red-400" />}
            <span className="flex-1">{t.text}</span>
            {t.undo && (
              <button onClick={() => { t.undo!(); haptic(); setItems((x) => x.filter((y) => y.id !== t.id)) }}
                className="rounded-xl px-3 py-1.5 font-semibold text-[#7cc4d6] active:bg-white/10">Hoàn tác</button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

/* ---------------- Hộp thoại xác nhận ---------------- */
interface DialogOpts { title: string; text?: string; ok?: string; cancel?: string; danger?: boolean }
type DialogState = DialogOpts & { resolve: (v: boolean) => void }
const DialogCtx = createContext<(o: DialogOpts) => Promise<boolean>>(async () => false)

export function DialogProvider({ children }: { children: ReactNode }) {
  const [st, setSt] = useState<DialogState | null>(null)
  const [open, setOpen] = useState(false)
  const ask = useCallback((o: DialogOpts) => new Promise<boolean>((resolve) => { setSt({ ...o, resolve }); setOpen(true) }), [])
  const close = (v: boolean) => { st?.resolve(v); setOpen(false) }
  return (
    <DialogCtx.Provider value={ask}>
      {children}
      <Dialog opened={open} onBackdropClick={() => close(false)} title={st?.title} content={st?.text}
        buttons={<>
          <DialogButton onClick={() => close(false)}>{st?.cancel || 'Huỷ'}</DialogButton>
          <DialogButton strong className={st?.danger ? '!text-red-500' : ''} onClick={() => close(true)}>{st?.ok || 'Đồng ý'}</DialogButton>
        </>} />
    </DialogCtx.Provider>
  )
}
export const useConfirm = () => useContext(DialogCtx)

/** Chép chữ vào clipboard, báo kết quả */
export async function copyText(text: string, toast: ToastFn, ok = 'Đã chép, dán vào Zalo nhé') {
  try { await navigator.clipboard.writeText(text); haptic(); toast(ok) } catch { toast('Không chép được, hãy bôi đen để chép', 'err') }
}

/** Màn hình rộng hơn px? (cập nhật khi xoay / đổi cỡ cửa sổ) */
export function useMinWidth(px: number) {
  const q = `(min-width: ${px}px)`
  const [ok, setOk] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q)
    const f = () => setOk(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [q])
  return ok
}
