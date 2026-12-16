import type { ReactNode } from 'react'
import { Button } from '../button'
import { Tooltip, TooltipContent, TooltipTrigger } from '../tooltip'
import { cn } from '../../lib/utils'

export interface StripeItem {
  key: string
  icon: ReactNode
  label: string
  active?: boolean
  onSelect?: () => void
}

function StripeButton({ item, side }: { item: StripeItem; side: 'left' | 'right' }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn('ide-sbtn', item.active && 'on')}
          aria-label={item.label}
          aria-pressed={item.active}
          onClick={item.onSelect}
        >
          {item.icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side === 'left' ? 'right' : 'left'}>{item.label}</TooltipContent>
    </Tooltip>
  )
}

/** 左右工具窗口图标条：shadcn Button + Tooltip */
export function SideStripe({
  side = 'left',
  items,
  footerItems,
  className,
}: {
  side?: 'left' | 'right'
  items: StripeItem[]
  footerItems?: StripeItem[]
  className?: string
}) {
  return (
    <div className={cn('ide-stripe', side, className)} role="toolbar" aria-orientation="vertical">
      {items.map((item) => (
        <StripeButton key={item.key} item={item} side={side} />
      ))}
      {footerItems && footerItems.length > 0 && (
        <>
          <span className="ide-grow" />
          {footerItems.map((item) => (
            <StripeButton key={item.key} item={item} side={side} />
          ))}
        </>
      )}
    </div>
  )
}
