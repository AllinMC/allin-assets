import { DockPane, useWorkbench } from '@/components/studio/workbench'
import {
  useCallback,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { ChevronUp, Columns2, Layers, Minus, X } from 'lucide-react'
import { Button, cn } from '@allin-assets/ui'
import { FileTypeIcon } from '@/components/repo/file-type-icon'

const MIN_WINDOW_WIDTH = 300
const MIN_WINDOW_HEIGHT = 220
const LAYER_PADDING = 12
const WINDOW_GAP = 8

export interface PreviewWindowSpec {
  id: string
  path: string
  title: string
  preview: ReactNode
}

interface PreviewWindowState extends PreviewWindowSpec {
  x: number
  y: number
  width: number
  height: number
  minimized: boolean
  z: number
}

export interface PreviewWindowsController {
  windows: PreviewWindowState[]
  activeId: string | null
  layerRef: { current: HTMLDivElement | null }
  openWindow: (spec: PreviewWindowSpec) => void
  focusWindow: (id: string) => void
  showWindow: (id: string) => void
  minimizeWindow: (id: string) => void
  closeWindow: (id: string) => void
  closeAllWindows: () => void
  updateWindowGeometry: (
    id: string,
    patch: Partial<Pick<PreviewWindowState, 'x' | 'y' | 'width' | 'height'>>,
  ) => void
  arrangeWindows: () => void
}

function measureLayer(layer: HTMLDivElement | null) {
  const rect = layer?.getBoundingClientRect()
  if (rect && rect.width > 0 && rect.height > 0) {
    return { width: rect.width, height: rect.height }
  }
  return {
    width: Math.max(480, window.innerWidth - 320),
    height: Math.max(360, window.innerHeight - 160),
  }
}

/** 多素材预览窗口管理器：双击素材打开独立窗口，可拖拽 / 缩放 / 最小化 / 并排对比 */
export function usePreviewWindows(): PreviewWindowsController {
  const [windows, setWindows] = useState<PreviewWindowState[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const zRef = useRef(20)
  const layerRef = useRef<HTMLDivElement | null>(null)

  const focusWindow = useCallback((id: string) => {
    zRef.current += 1
    const z = zRef.current
    setWindows((prev) => prev.map((win) => (win.id === id ? { ...win, z } : win)))
    setActiveId(id)
  }, [])

  const showWindow = useCallback((id: string) => {
    zRef.current += 1
    const z = zRef.current
    setWindows((prev) => prev.map((win) => (win.id === id ? { ...win, minimized: false, z } : win)))
    setActiveId(id)
  }, [])

  const minimizeWindow = useCallback(
    (id: string) => {
      setWindows((prev) => prev.map((win) => (win.id === id ? { ...win, minimized: true } : win)))
      setActiveId((current) => {
        if (current !== id) return current
        const next = windows
          .filter((win) => win.id !== id && !win.minimized)
          .sort((a, b) => b.z - a.z)[0]
        return next?.id ?? null
      })
    },
    [windows],
  )

  const closeWindow = useCallback(
    (id: string) => {
      setWindows((prev) => prev.filter((win) => win.id !== id))
      setActiveId((current) => {
        if (current !== id) return current
        const next = windows
          .filter((win) => win.id !== id && !win.minimized)
          .sort((a, b) => b.z - a.z)[0]
        return next?.id ?? null
      })
    },
    [windows],
  )

  const closeAllWindows = useCallback(() => {
    setWindows([])
    setActiveId(null)
  }, [])

  const updateWindowGeometry = useCallback(
    (id: string, patch: Partial<Pick<PreviewWindowState, 'x' | 'y' | 'width' | 'height'>>) => {
      setWindows((prev) => prev.map((win) => (win.id === id ? { ...win, ...patch } : win)))
    },
    [],
  )

  const openWindow = useCallback((spec: PreviewWindowSpec) => {
    const bounds = measureLayer(layerRef.current)
    zRef.current += 1
    const z = zRef.current
    setWindows((prev) => {
      const existing = prev.find((win) => win.id === spec.id)
      if (existing) {
        return prev.map((win) =>
          win.id === spec.id ? { ...win, ...spec, minimized: false, z } : win,
        )
      }
      const count = prev.length
      const width = Math.max(320, Math.min(660, Math.round(bounds.width * 0.54)))
      const height = Math.max(260, Math.min(540, Math.round(bounds.height * 0.68)))
      const maxX = Math.max(8, bounds.width - width - 8)
      const maxY = Math.max(8, bounds.height - height - 8)
      const x = Math.max(8, Math.min(maxX, 24 + (count % 5) * 28))
      const y = Math.max(8, Math.min(maxY, 20 + (count % 5) * 24))
      return [...prev, { ...spec, x, y, width, height, minimized: false, z }]
    })
    setActiveId(spec.id)
  }, [])

  const arrangeWindows = useCallback(() => {
    const bounds = measureLayer(layerRef.current)
    setWindows((prev) => {
      if (prev.length === 0) return prev
      const count = prev.length
      const columns =
        count <= 2
          ? count
          : Math.min(
              count,
              Math.max(
                2,
                Math.floor(
                  (bounds.width - LAYER_PADDING * 2 + WINDOW_GAP) / (MIN_WINDOW_WIDTH + WINDOW_GAP),
                ),
              ),
            )
      const rows = Math.ceil(count / columns)
      const cellWidth = Math.floor(
        (bounds.width - LAYER_PADDING * 2 - WINDOW_GAP * (columns - 1)) / columns,
      )
      const cellHeight = Math.floor(
        (bounds.height - LAYER_PADDING * 2 - WINDOW_GAP * (rows - 1)) / rows,
      )
      const width = Math.max(MIN_WINDOW_WIDTH, cellWidth)
      const height = Math.max(MIN_WINDOW_HEIGHT, cellHeight)
      return prev.map((win, index) => {
        zRef.current += 1
        const column = index % columns
        const row = Math.floor(index / columns)
        return {
          ...win,
          minimized: false,
          x: LAYER_PADDING + column * (width + WINDOW_GAP),
          y: LAYER_PADDING + row * (height + WINDOW_GAP),
          width,
          height,
          z: zRef.current,
        }
      })
    })
  }, [])

  return {
    windows,
    activeId,
    layerRef,
    openWindow,
    focusWindow,
    showWindow,
    minimizeWindow,
    closeWindow,
    closeAllWindows,
    updateWindowGeometry,
    arrangeWindows,
  }
}

/** 浮动预览窗口层：渲染在页面主区域内部，不遮挡页眉 / 底部工具栏 */
export function PreviewWindowsLayer({ controller }: { controller: PreviewWindowsController }) {
  const ctx = useWorkbench()
  if (!ctx) return <FloatingLayer controller={controller} />
  return (
    <>
      {controller.windows.map((win) => (
        <DockPane
          key={win.id}
          id={'doc:' + win.id}
          title={win.title}
          hint={win.path}
          close={() => controller.closeWindow(win.id)}
          focusKey={win.id === controller.activeId ? win.z : undefined}
        >
          <div className="wb-document">{win.preview}</div>
        </DockPane>
      ))}
    </>
  )
}
function FloatingLayer({ controller }: { controller: PreviewWindowsController }) {
  const { windows, activeId, layerRef, focusWindow, minimizeWindow, closeWindow } = controller

  const startDrag = (event: ReactPointerEvent<HTMLElement>, win: PreviewWindowState) => {
    if (event.button !== 0) return
    if ((event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    event.stopPropagation()
    focusWindow(win.id)
    const layer = layerRef.current
    if (!layer) return
    const bounds = layer.getBoundingClientRect()
    const startX = event.clientX
    const startY = event.clientY
    const originX = win.x
    const originY = win.y
    const maxX = Math.max(0, bounds.width - win.width)
    const maxY = Math.max(0, bounds.height - win.height)
    const onMove = (moveEvent: PointerEvent) => {
      controller.updateWindowGeometry(win.id, {
        x: Math.max(0, Math.min(maxX, originX + moveEvent.clientX - startX)),
        y: Math.max(0, Math.min(maxY, originY + moveEvent.clientY - startY)),
      })
    }
    const stop = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      document.body.classList.remove('ws-pv-dragging')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    document.body.classList.add('ws-pv-dragging')
  }

  const startResize = (event: ReactPointerEvent<HTMLElement>, win: PreviewWindowState) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    focusWindow(win.id)
    const layer = layerRef.current
    if (!layer) return
    const bounds = layer.getBoundingClientRect()
    const startX = event.clientX
    const startY = event.clientY
    const originWidth = win.width
    const originHeight = win.height
    const maxWidth = Math.max(MIN_WINDOW_WIDTH, bounds.width - win.x)
    const maxHeight = Math.max(MIN_WINDOW_HEIGHT, bounds.height - win.y)
    const onMove = (moveEvent: PointerEvent) => {
      controller.updateWindowGeometry(win.id, {
        width: Math.max(
          MIN_WINDOW_WIDTH,
          Math.min(maxWidth, originWidth + moveEvent.clientX - startX),
        ),
        height: Math.max(
          MIN_WINDOW_HEIGHT,
          Math.min(maxHeight, originHeight + moveEvent.clientY - startY),
        ),
      })
    }
    const stop = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      document.body.classList.remove('ws-pv-resizing')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    document.body.classList.add('ws-pv-resizing')
  }

  return (
    <div ref={layerRef} className="ws-pv-layer" aria-label="预览窗口层">
      {windows
        .filter((win) => !win.minimized)
        .map((win) => (
          <section
            key={win.id}
            className={cn('ws-pv-window', activeId === win.id && 'active')}
            style={{
              left: win.x,
              top: win.y,
              width: win.width,
              height: win.height,
              zIndex: win.z,
            }}
            aria-label={`预览窗口 ${win.title}`}
            onPointerDown={() => focusWindow(win.id)}
          >
            <header className="ws-pv-head" onPointerDown={(event) => startDrag(event, win)}>
              <span className="ws-pv-head-icon">
                <FileTypeIcon path={win.path} size={14} />
              </span>
              <span className="ws-pv-title" title={win.title}>
                {win.title}
              </span>
              <span className="ws-pv-path" title={win.path}>
                {win.path}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`最小化预览窗口 ${win.title}`}
                title="收纳到预览坞"
                onClick={() => minimizeWindow(win.id)}
              >
                <Minus size={13} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`关闭预览窗口 ${win.title}`}
                title="关闭预览窗口"
                onClick={() => closeWindow(win.id)}
              >
                <X size={13} />
              </Button>
            </header>
            <div className="ws-pv-body">{win.preview}</div>
            <div
              className="ws-pv-resize"
              title="拖拽调整窗口大小"
              onPointerDown={(event) => startResize(event, win)}
            />
          </section>
        ))}
    </div>
  )
}

/** 底部预览窗口坞：收纳所有已打开的预览窗口，支持恢复 / 关闭 / 并排对比 */
export function PreviewWindowsDock({ controller }: { controller: PreviewWindowsController }) {
  const {
    windows,
    activeId,
    showWindow,
    focusWindow,
    minimizeWindow,
    closeWindow,
    closeAllWindows,
    arrangeWindows,
  } = controller

  const ctx = useWorkbench()
  if (ctx || windows.length === 0) return null

  return (
    <div className="ws-pv-dock" role="region" aria-label="预览窗口坞">
      <div className="ws-pv-dock-label">
        <Layers size={13} />
        <span>预览窗口</span>
        <span className="ws-pv-dock-count">{windows.length}</span>
      </div>
      <div className="ws-pv-dock-chips">
        {windows.map((win) => {
          const visible = !win.minimized
          const active = visible && activeId === win.id
          return (
            <div
              key={win.id}
              className={cn('ws-pv-chip', active && 'active', win.minimized && 'minimized')}
            >
              <button
                type="button"
                className="ws-pv-chip-main"
                title={win.path}
                onClick={() => (visible ? focusWindow(win.id) : showWindow(win.id))}
              >
                <FileTypeIcon path={win.path} size={12} />
                <span className="ws-pv-chip-name">{win.title}</span>
              </button>
              <button
                type="button"
                className="ws-pv-chip-toggle"
                aria-label={visible ? `收纳预览窗口 ${win.title}` : `恢复预览窗口 ${win.title}`}
                title={visible ? '收纳到预览坞' : '恢复预览窗口'}
                onClick={() => (visible ? minimizeWindow(win.id) : showWindow(win.id))}
              >
                {visible ? <Minus size={11} /> : <ChevronUp size={11} />}
              </button>
              <button
                type="button"
                className="ws-pv-chip-close"
                aria-label={`关闭预览窗口 ${win.title}`}
                title="关闭预览窗口"
                onClick={() => closeWindow(win.id)}
              >
                <X size={11} />
              </button>
            </div>
          )
        })}
      </div>
      <div className="ws-pv-dock-actions">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={windows.length < 2}
          onClick={arrangeWindows}
          aria-label="并排对比所有预览窗口"
          title="并排对比所有预览窗口"
        >
          <Columns2 size={13} />
          <span>并排对比</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={closeAllWindows}
          aria-label="关闭全部预览窗口"
          title="关闭全部预览窗口"
        >
          <X size={13} />
          <span>全部关闭</span>
        </Button>
      </div>
    </div>
  )
}
