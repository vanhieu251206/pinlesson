import type { ReactNode } from 'react'
import { MousePointerClick } from 'lucide-react'
import { InSplit, useMinWidth } from '@/components/ui'

/**
 * Danh sách + chi tiết (list-detail):
 * - Màn rộng (≥ 1024px): 2 khung cạnh nhau, mỗi khung cuộn riêng.
 * - Màn hẹp: chỉ 1 khung (có chi tiết thì hiện chi tiết, không thì danh sách) như cũ.
 */
export function Split({ list, detail, empty }: { list: ReactNode; detail?: ReactNode; empty: string }) {
  const wide = useMinWidth(1024)
  if (!wide) return <>{detail ?? list}</>
  return (
    <div className="flex h-full">
      <div className="h-full w-[420px] shrink-0 overflow-y-auto border-r border-black/[.06] dark:border-white/10">{list}</div>
      <div className="h-full min-w-0 flex-1 overflow-y-auto" data-testid="split-detail">
        {detail
          ? <InSplit.Provider value>{detail}</InSplit.Provider>
          : <div className="flex h-full flex-col items-center justify-center gap-3 text-muted"><MousePointerClick className="h-8 w-8" /><span className="text-[15px]">{empty}</span></div>}
      </div>
    </div>
  )
}
