export const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(Math.round(n)) + 'đ'
/** 150000 → '150k', 1500000 → '1,5tr' */
export function short(n: number) {
  const a = Math.abs(n)
  if (a >= 1_000_000) return (n / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + 'tr'
  if (a >= 1000) return (n / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 0 }) + 'k'
  return String(n)
}

/** "120.000" / "120000" / "120k" / "1,5tr" → số */
export function parseMoney(s: string): number {
  const t = s.trim().toLowerCase().replace(/\s|đ/g, '')
  if (!t) return 0
  const unit = t.endsWith('tr') ? 1_000_000 : t.endsWith('k') ? 1000 : 1
  const body = t.replace(/(tr|k)$/, '')
  const n = unit > 1 && /^\d+[.,]\d{1,3}$/.test(body) ? Number(body.replace(',', '.')) : Number(body.replace(/[.,]/g, ''))
  if (!Number.isFinite(n)) return 0
  return Math.round(n * unit)
}
export const moneyInput = (n: number) => (n ? new Intl.NumberFormat('vi-VN').format(n) : '')
