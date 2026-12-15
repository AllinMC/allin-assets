import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** 轻量统计卡（配 NumberTicker 做数字动效） */
export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon
  label: string
  value: ReactNode
  hint?: string
}) {
  return (
    <div className="rounded-xl border bg-card/60 p-4 backdrop-blur">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="size-3.5" />
        {label}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}
