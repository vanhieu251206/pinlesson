const pad = (n: number) => String(n).padStart(2, '0')

/** Date → 'YYYY-MM-DD' theo giờ máy */
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => toISO(new Date())
export const nowHM = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function addDays(iso: string, n: number) {
  const d = parseISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}
export const weekday = (iso: string) => parseISO(iso).getDay()
export const monthOf = (iso: string) => iso.slice(0, 7)
export function addMonths(month: string, n: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
/** Thời điểm bắt đầu buổi */
export function at(iso: string, hm: string) {
  const d = parseISO(iso)
  const [h, m] = hm.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return d
}
export function addMinutes(hm: string, mins: number) {
  const [h, m] = hm.split(':').map(Number)
  const t = (((h * 60 + m + mins) % 1440) + 1440) % 1440
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}

export const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
export const WD_LONG = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']
/** 'T3, 08/12' */
export const fmtDay = (iso: string) => `${WD[weekday(iso)]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`
/** 'Tháng 12/2026' */
export const fmtMonth = (m: string) => `Tháng ${Number(m.slice(5, 7))}/${m.slice(0, 4)}`
export const fmtDur = (mins: number) => (mins % 60 ? (mins >= 60 ? `${Math.floor(mins / 60)}h${pad(mins % 60)}` : `${mins} phút`) : `${mins / 60} tiếng`)
