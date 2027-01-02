import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'

export interface AssetContextMenuState {
  x: number
  y: number
  path: string
}

/**
 * 资源多选 hook：
 * - 单击：单选
 * - Ctrl / ⌘ 点击：切换选择（点选）
 * - Shift 点击：以锚点做区间连选
 * - Ctrl / ⌘ + A：全选当前可见项
 * - 右键：未选中项先单选；已选中项保留多选；Esc 关闭 / 清除选择
 */
export function useAssetSelection({
  orderedPaths,
  primaryPath,
  onPrimaryChange,
  resetKey,
}: {
  orderedPaths: string[]
  /** 受控主选中项（工作台把主选中项同步到 URL file 参数）；不传则由 hook 自管 */
  primaryPath?: string | null
  onPrimaryChange?: (path: string | null) => void
  /** 变化时清空选择（标签 / 分类 / 搜索 / 修订等切换） */
  resetKey?: string
}) {
  const [selectedPaths, setSelectedPaths] = useState<string[]>(() =>
    primaryPath ? [primaryPath] : [],
  )
  const [activePath, setActivePath] = useState<string | null>(() => primaryPath ?? null)
  const [contextMenu, setContextMenu] = useState<AssetContextMenuState | null>(null)

  const anchorRef = useRef<string | null>(primaryPath ?? null)
  const externalPrimaryRef = useRef<string | null | undefined>(primaryPath)
  const resetKeyRef = useRef(resetKey)
  const orderedRef = useRef(orderedPaths)
  const onChangeRef = useRef(onPrimaryChange)
  orderedRef.current = orderedPaths
  onChangeRef.current = onPrimaryChange

  useEffect(() => {
    if (resetKeyRef.current === resetKey) return
    resetKeyRef.current = resetKey
    setSelectedPaths([])
    setActivePath(null)
    setContextMenu(null)
    anchorRef.current = null
    if (primaryPath !== undefined) {
      externalPrimaryRef.current = null
      onChangeRef.current?.(null)
    }
  }, [resetKey, primaryPath])

  useEffect(() => {
    if (primaryPath === undefined) return
    if (externalPrimaryRef.current === primaryPath) return
    externalPrimaryRef.current = primaryPath
    setContextMenu(null)
    if (!primaryPath) {
      setSelectedPaths([])
      setActivePath(null)
      anchorRef.current = null
      return
    }
    setSelectedPaths([primaryPath])
    setActivePath(primaryPath)
    anchorRef.current = primaryPath
  }, [primaryPath])

  const commitPrimary = useCallback(
    (path: string | null) => {
      if (primaryPath === undefined) return
      externalPrimaryRef.current = path
      onChangeRef.current?.(path)
    },
    [primaryPath],
  )

  const selectItem = useCallback(
    (path: string, event?: ReactMouseEvent<Element>) => {
      const toggle = !!event && (event.metaKey || event.ctrlKey)
      const range = !!event && event.shiftKey
      let next: string[]

      if (range) {
        const order = orderedRef.current
        const anchor = anchorRef.current
        const start = anchor ? order.indexOf(anchor) : -1
        const end = order.indexOf(path)
        if (start >= 0 && end >= 0) {
          const [from, to] = start <= end ? [start, end] : [end, start]
          next = order.slice(from, to + 1)
          if (toggle) next = Array.from(new Set([...selectedPaths, ...next]))
        } else {
          next = [path]
        }
      } else if (toggle) {
        next = selectedPaths.includes(path)
          ? selectedPaths.filter((item) => item !== path)
          : [...selectedPaths, path]
        anchorRef.current = path
      } else {
        next = [path]
        anchorRef.current = path
      }

      setSelectedPaths(next)
      const nextPrimary = next.includes(path) ? path : (next[next.length - 1] ?? null)
      setActivePath(nextPrimary)
      commitPrimary(nextPrimary)
    },
    [commitPrimary, selectedPaths],
  )

  const openContextMenu = useCallback(
    (path: string, event: ReactMouseEvent<Element>) => {
      event.preventDefault()
      event.stopPropagation()
      if (!selectedPaths.includes(path)) {
        setSelectedPaths([path])
        anchorRef.current = path
      }
      setActivePath(path)
      commitPrimary(path)
      setContextMenu({ x: event.clientX, y: event.clientY, path })
    },
    [commitPrimary, selectedPaths],
  )

  const closeContextMenu = useCallback(() => setContextMenu(null), [])

  const clearSelection = useCallback(() => {
    setSelectedPaths([])
    setActivePath(null)
    setContextMenu(null)
    anchorRef.current = null
    commitPrimary(null)
  }, [commitPrimary])

  const selectAll = useCallback(() => {
    const all = [...orderedRef.current]
    if (all.length === 0) return
    setSelectedPaths(all)
    const primary =
      anchorRef.current && all.includes(anchorRef.current) ? anchorRef.current : all[0]!
    setActivePath(primary)
    commitPrimary(primary)
  }, [commitPrimary])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null)
          return
        }
        if (selectedPaths.length > 0 && !document.querySelector('[role="dialog"]')) {
          clearSelection()
        }
        return
      }
      if (document.querySelector('[role="dialog"]')) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault()
        selectAll()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [clearSelection, contextMenu, selectedPaths.length, selectAll])

  return {
    selectedPaths,
    activePath,
    contextMenu,
    selectItem,
    openContextMenu,
    closeContextMenu,
    clearSelection,
    selectAll,
  }
}
