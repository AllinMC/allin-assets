import type { ComponentProps } from 'react'
import { Search } from 'lucide-react'
import { Input } from '../input'
import { cn } from '../../lib/utils'

/** 带搜索图标的输入框（shadcn Input + lucide 图标） */
export function SearchField({ className, ...props }: ComponentProps<typeof Input>) {
  return (
    <div className={cn('ide-search-field', className)}>
      <Search size={11} aria-hidden="true" />
      <Input className="ide-field ide-field-search" {...props} />
    </div>
  )
}
