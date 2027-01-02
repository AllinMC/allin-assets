import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@allin-assets/ui'

/**
 * 底部状态栏的可点击状态：
 * - hover / focus 显示浮层详情（portal 固定定位，避免被滚动容器裁剪）
 * - 点击执行主操作（跳转到对应详情 / 打开面板 / 弹窗）
 */
export function StatusPopover({
  trigger,
  popover,
  onClick,
  ariaLabel,
  className,
  align = 'left',
}: {
  trigger: ReactNode
  popover: ReactNode | ((close: () => void) => ReactNode)
  onClick?: () => void
  ariaLabel?: string
  className?: string
  align?: 'left' | 'right'
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<number | null>(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ left: 0, top: 0 })
  const popoverId = useId()

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  const close = useCallback(() => {
    clearCloseTimer()
    setOpen(false)
  }, [])

  const show = useCallback(() => {
    clearCloseTimer()
    setOpen(true)
  }, [])

  const scheduleClose = useCallback(() => {
    clearCloseTimer()
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 180)
  }, [])

  useEffect(() => () => clearCloseTimer(), [])

  const updatePosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect()
    const panel = popoverRef.current
    if (!rect || !panel) return
    const { width, height } = panel.getBoundingClientRect()
    const left = align === 'right' ? rect.right - width : rect.left
    const top = rect.top - height - 6
    const fit = (n: number, max: number) => Math.max(8, Math.min(n, max - 8))
    setPos({
      left: fit(left, window.innerWidth - width),
      top: fit(
        top < 8 && rect.bottom + 6 + height <= window.innerHeight - 8 ? rect.bottom + 6 : top,
        window.innerHeight - height,
      ),
    })
  }, [align])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    const observer = new ResizeObserver(updatePosition)
    if (popoverRef.current) observer.observe(popoverRef.current)
    if (triggerRef.current) observer.observe(triggerRef.current)
    return () => observer.disconnect()
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return
    const onResize = () => updatePosition()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      close()
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onResize, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onResize, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [close, open, updatePosition])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={cn('ide-sitem ide-status-trigger', open && 'open', className)}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onMouseEnter={show}
        onMouseLeave={scheduleClose}
        onFocus={show}
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null
          if (next && popoverRef.current?.contains(next)) return
          scheduleClose()
        }}
        onClick={() => {
          if (onClick) {
            close()
            onClick()
          } else {
            setOpen((value) => !value)
          }
        }}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            className="ide-status-pop"
            role="dialog"
            aria-label={ariaLabel ?? '状态详情'}
            style={pos}
            onMouseEnter={show}
            onMouseLeave={scheduleClose}
          >
            {typeof popover === 'function' ? popover(close) : popover}
          </div>,
          document.body,
        )}
    </>
  )
}
