import { DockPane, useWorkbench } from '@/components/studio/workbench'
export function ResizableDetailDock(props: { storageKey: string; children: ReactNode }) {
  const ctx = useWorkbench()
  if (!ctx) return <LegacyDetailDock {...props} />
  return (
    <DockPane id="details" title="详情">
      {props.children}
    </DockPane>
  )
}
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'

const MIN_DETAIL_WIDTH = 180
const MAX_DETAIL_WIDTH = 720

function readDetailWidth(storageKey: string): number | null {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return null
    const value = Number(raw)
    if (!Number.isFinite(value) || value < MIN_DETAIL_WIDTH || value > MAX_DETAIL_WIDTH) return null
    return Math.round(value)
  } catch {
    return null
  }
}

/** 可拖拽调整宽度的右侧详情停靠栏（按仓库持久化宽度，双击手柄恢复默认） */
function LegacyDetailDock({ storageKey, children }: { storageKey: string; children: ReactNode }) {
  const [width, setWidth] = useState<number | null>(() => readDetailWidth(storageKey))
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setWidth(readDetailWidth(storageKey))
  }, [storageKey])

  useEffect(() => {
    if (width === null) return
    try {
      window.localStorage.setItem(storageKey, String(width))
    } catch {
      // localStorage 不可用时仅保留当前会话宽度
    }
  }, [storageKey, width])

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const wrap = wrapRef.current
    if (!wrap) return
    const parent = wrap.parentElement
    const startX = event.clientX
    const startWidth = wrap.getBoundingClientRect().width
    const totalWidth = parent?.getBoundingClientRect().width ?? window.innerWidth
    const maxWidth = Math.max(240, Math.min(MAX_DETAIL_WIDTH, totalWidth - 280))

    const onMove = (moveEvent: PointerEvent) => {
      const next = Math.round(startWidth + (startX - moveEvent.clientX))
      setWidth(Math.max(MIN_DETAIL_WIDTH, Math.min(maxWidth, next)))
    }
    const stop = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      document.body.classList.remove('ws-detail-resizing')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    document.body.classList.add('ws-detail-resizing')
  }

  const resetWidth = () => {
    setWidth(null)
    try {
      window.localStorage.removeItem(storageKey)
    } catch {
      // 忽略存储失败
    }
  }

  const style = width === null ? undefined : ({ flexBasis: width, width } as CSSProperties)

  return (
    <div ref={wrapRef} className="ws-detail-dock-wrap" style={style}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="拖拽调整详情面板宽度"
        title="拖拽调整宽度；双击恢复默认"
        className="ws-detail-resizer"
        onPointerDown={startResize}
        onDoubleClick={resetWidth}
      />
      {children}
    </div>
  )
}
