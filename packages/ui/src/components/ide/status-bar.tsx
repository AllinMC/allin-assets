import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

/** 底部状态栏：左右插槽 */
export function StatusBar({
  left,
  right,
  className,
}: {
  left?: ReactNode
  right?: ReactNode
  className?: string
}) {
  return (
    <footer className={cn('ide-statusbar', className)}>
      {left}
      <span className="ide-grow" />
      {right}
    </footer>
  )
}

/** 状态栏条目 */
export function StatusBarItem({
  children,
  className,
  title,
}: {
  children: ReactNode
  className?: string
  title?: string
}) {
  return (
    <span className={cn('ide-sitem', className)} title={title}>
      {children}
    </span>
  )
}
