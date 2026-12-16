import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export interface WindowTitleBarProps {
  left?: ReactNode
  center?: ReactNode
  right?: ReactNode
  className?: string
}

/** 应用标题栏：左 / 中 / 右插槽 */
export function WindowTitleBar({ left, center, right, className }: WindowTitleBarProps) {
  return (
    <header className={cn('ide-titlebar', className)}>
      <div className="ide-tb-left">{left}</div>
      <div className="ide-tb-center">{center}</div>
      <div className="ide-tb-right">{right}</div>
    </header>
  )
}
