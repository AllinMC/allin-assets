import { Fragment, type ReactNode } from 'react'
import { cn } from '../../lib/utils'

export interface PropertyItem {
  label: ReactNode
  value: ReactNode
}

/** 属性面板的键值列表 */
export function PropertyList({ items, className }: { items: PropertyItem[]; className?: string }) {
  return (
    <dl className={cn('ide-kv', className)}>
      {items.map((item, index) => (
        <Fragment key={index}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}
