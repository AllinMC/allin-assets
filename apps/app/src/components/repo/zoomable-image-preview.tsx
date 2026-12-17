import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Minus, Plus } from 'lucide-react'
import { cn } from '@allin-assets/ui'

const MIN_SCALE = 0.25
const MAX_SCALE = 8
const ZOOM_STEP = 1.25

interface ImageViewState {
  scale: number
  x: number
  y: number
}

function clampScale(scale: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale))
}

/**
 * 可缩放贴图预览：Ctrl / ⌘ + 滚轮以光标为中心缩放，Ctrl/⌘ 加号 / 减号 / 0 快捷缩放，
 * 放大后拖动平移，双击或点击百分比按钮适应窗口。
 */
export function ZoomableImagePreview({
  src,
  alt,
  compact = false,
}: {
  src: string
  alt: string
  compact?: boolean
}) {
  const [view, setView] = useState<ImageViewState>({ scale: 1, x: 0, y: 0 })
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [panning, setPanning] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setView({ scale: 1, x: 0, y: 0 })
    setPanning(false)
  }, [src])

  const zoomBy = useCallback((factor: number) => {
    setView((prev) => {
      const nextScale = clampScale(prev.scale * factor)
      if (Math.abs(nextScale - prev.scale) < 0.001) return prev
      const ratio = nextScale / prev.scale
      return {
        scale: nextScale,
        x: prev.x * ratio,
        y: prev.y * ratio,
      }
    })
  }, [])

  const resetView = useCallback(() => {
    setView({ scale: 1, x: 0, y: 0 })
  }, [])

  // 原生 wheel 监听保证 Ctrl / ⌘ + 滚轮不会触发浏览器页面缩放
  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      if (event.deltaY === 0) return
      const rect = element.getBoundingClientRect()
      const cursorX = event.clientX - (rect.left + rect.width / 2)
      const cursorY = event.clientY - (rect.top + rect.height / 2)
      const factor = Math.exp(-event.deltaY * 0.0015)
      setView((prev) => {
        const nextScale = clampScale(prev.scale * factor)
        if (Math.abs(nextScale - prev.scale) < 0.001) return prev
        const ratio = nextScale / prev.scale
        return {
          scale: nextScale,
          x: cursorX - (cursorX - prev.x) * ratio,
          y: cursorY - (cursorY - prev.y) * ratio,
        }
      })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  // 鼠标悬停或预览聚焦时监听 Ctrl / ⌘ 快捷键
  useEffect(() => {
    if (!hovered && !focused) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }
      let handled = true
      if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd') {
        zoomBy(ZOOM_STEP)
      } else if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract') {
        zoomBy(1 / ZOOM_STEP)
      } else if (event.key === '0' || event.code === 'Numpad0') {
        resetView()
      } else {
        handled = false
      }
      if (handled) event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [focused, hovered, resetView, zoomBy])

  const startPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || view.scale === 1) return
    if ((event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    containerRef.current?.focus({ preventScroll: true })
    const startX = event.clientX
    const startY = event.clientY
    const originX = view.x
    const originY = view.y
    setPanning(true)
    const onMove = (moveEvent: PointerEvent) => {
      setView((prev) => ({
        ...prev,
        x: originX + moveEvent.clientX - startX,
        y: originY + moveEvent.clientY - startY,
      }))
    }
    const stop = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      setPanning(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        'ws-img-zoom',
        compact ? 'ide-pane-preview compact' : 'ide-preview-frame ws-img-zoom-frame',
        panning && 'panning',
      )}
      tabIndex={0}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPointerDown={(event) => {
        if (event.button === 0) containerRef.current?.focus({ preventScroll: true })
      }}
    >
      <div
        className={cn('ws-img-zoom-viewport', view.scale !== 1 && 'can-pan', panning && 'panning')}
        title="Ctrl+滚轮 / Ctrl+加减号缩放，Ctrl+0 适应窗口；拖动平移，双击还原"
        onPointerDown={startPan}
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest('button')) return
          resetView()
        }}
      >
        <div
          className="ide-checker ide-preview-inner ws-img-zoom-content"
          style={{
            transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
          }}
        >
          <img src={src} alt={alt} className="ide-preview-img" draggable={false} />
        </div>
      </div>
      <div className="ws-img-zoom-toolbar" role="group" aria-label="图片缩放">
        <button
          type="button"
          className="ws-img-zoom-btn"
          onClick={() => zoomBy(1 / ZOOM_STEP)}
          aria-label="缩小图片"
          title="缩小（Ctrl+-）"
        >
          <Minus size={13} />
        </button>
        <button
          type="button"
          className="ws-img-zoom-value"
          onClick={resetView}
          aria-label="适应窗口并重置缩放"
          title="适应窗口（Ctrl+0）"
        >
          {Math.round(view.scale * 100)}%
        </button>
        <button
          type="button"
          className="ws-img-zoom-btn"
          onClick={() => zoomBy(ZOOM_STEP)}
          aria-label="放大图片"
          title="放大（Ctrl++）"
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  )
}
