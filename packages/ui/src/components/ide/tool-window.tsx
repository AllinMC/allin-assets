import type { ReactNode } from 'react'
import { ScrollArea } from '../scroll-area'
import { cn } from '../../lib/utils'

/** IDE 工具窗口：标题栏（标题 + 操作区）+ 可滚动内容区（shadcn ScrollArea） */
export function ToolWindow({
  side = 'left',
  title,
  actions,
  children,
  className,
}: {
  side?: 'left' | 'right'
  title: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <aside className={cn('ide-tw', side, className)}>
      <div className="ide-tw-head">
        <span className="ide-tw-title">{title}</span>
        {actions ? <span className="ide-tw-actions">{actions}</span> : null}
      </div>
      <ScrollArea className="ide-tw-scroll">
        <div className="ide-tw-body">{children}</div>
      </ScrollArea>
    </aside>
  )
}
