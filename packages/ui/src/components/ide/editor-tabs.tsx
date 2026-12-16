import type { ReactNode } from 'react'
import { Tabs, TabsList, TabsTrigger } from '../tabs'
import { cn } from '../../lib/utils'

export interface EditorTabItem {
  value: string
  label: ReactNode
  icon?: ReactNode
  status?: ReactNode
  badge?: ReactNode
}

/** 编辑器标签栏（基于 shadcn Tabs；内容区由调用方按受控 value 渲染） */
export function EditorTabs({
  value,
  onValueChange,
  items,
  trailing,
  className,
}: {
  value: string
  onValueChange: (value: string) => void
  items: EditorTabItem[]
  trailing?: ReactNode
  className?: string
}) {
  return (
    <Tabs value={value} onValueChange={onValueChange} className={cn('ide-tabs-root', className)}>
      <TabsList variant="line" className="ide-tabs">
        {items.map((item) => (
          <TabsTrigger key={item.value} value={item.value} className="ide-tab">
            {item.icon}
            <span className="tname">{item.label}</span>
            {item.status}
            {item.badge}
          </TabsTrigger>
        ))}
        <span className="ide-grow" />
        {trailing}
      </TabsList>
    </Tabs>
  )
}
