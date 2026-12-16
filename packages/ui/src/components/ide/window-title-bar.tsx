import type { ReactNode } from 'react'
import { Minus, Square, X } from 'lucide-react'
import { cn } from '../../lib/utils'

export interface WindowTitleBarProps {
  left?: ReactNode
  center?: ReactNode
  right?: ReactNode
  className?: string
}

/** 桌面 App 风格标题栏：左 / 中 / 右插槽 + 装饰性窗口控制按钮 */
export function WindowTitleBar({ left, center, right, className }: WindowTitleBarProps) {
  return (
    <header className={cn('ide-titlebar', className)}>
      <div className="ide-tb-left">{left}</div>
      <div className="ide-tb-center">{center}</div>
      <div className="ide-tb-right">
        {right}
        <div className="ide-wincontrols" aria-hidden="true">
          <span className="ide-winbtn">
            <Minus size={12} />
          </span>
          <span className="ide-winbtn">
            <Square size={12} />
          </span>
          <span className="ide-winbtn close">
            <X size={12} />
          </span>
        </div>
      </div>
    </header>
  )
}
