import { useRef, useEffect, useState, type ReactNode } from 'react'
import { Columns2, Ellipsis, Folder, Plus, X } from 'lucide-react'
import {
  cn,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@allin-assets/ui'

export interface DirectoryTab {
  id: string
  path: string
}

export type DirectoryPane = 'primary' | 'secondary'

interface DirectoryTabsState {
  tabs: DirectoryTab[]
  activeId: string
  split: boolean
  secondaryId: string | null
  focusedPane: DirectoryPane
}

interface PersistedDirectoryTabs extends DirectoryTabsState {
  version: 1
}

export interface DirectoryTabsController extends DirectoryTabsState {
  secondaryTab: DirectoryTab | null
  addTab: (path?: string) => void
  activateTab: (id: string) => void
  reorder: (id: string, before: string) => void
  closeTab: (id: string) => void
  toggleSplit: () => void
  setFocusedPane: (pane: DirectoryPane) => void
  navigateSecondary: (path: string) => void
}

let fallbackTabId = 0

function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  fallbackTabId += 1
  return `dir-tab-${Date.now().toString(36)}-${fallbackTabId}`
}

function createTab(path: string): DirectoryTab {
  return { id: createTabId(), path }
}

function isValidTab(value: unknown): value is DirectoryTab {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as DirectoryTab).id === 'string' &&
    typeof (value as DirectoryTab).path === 'string'
  )
}

function loadState(storageKey: string, currentPath: string | null): DirectoryTabsState {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedDirectoryTabs>
      const tabs = Array.isArray(parsed.tabs) ? parsed.tabs.filter(isValidTab) : []
      if (tabs.length > 0) {
        const active = tabs.find((tab) => tab.id === parsed.activeId) ?? tabs[0]!
        const secondary =
          parsed.split &&
          typeof parsed.secondaryId === 'string' &&
          parsed.secondaryId !== active.id &&
          tabs.some((tab) => tab.id === parsed.secondaryId)
            ? parsed.secondaryId
            : null
        const split = !!parsed.split && secondary !== null
        const syncedTabs =
          currentPath !== null
            ? tabs.map((tab) => (tab.id === active.id ? { ...tab, path: currentPath } : tab))
            : tabs
        return {
          tabs: syncedTabs,
          activeId: active.id,
          split,
          secondaryId: secondary,
          focusedPane: split && parsed.focusedPane === 'secondary' ? 'secondary' : 'primary',
        }
      }
    }
  } catch {
    // localStorage 不可用时退回内存初始状态
  }
  const initial = createTab(currentPath ?? '')
  return {
    tabs: [initial],
    activeId: initial.id,
    split: false,
    secondaryId: null,
    focusedPane: 'primary',
  }
}

/** 目录页签共享状态：多页签打开、关闭、切换与双目录分屏（按仓库 / 页面持久化到 localStorage） */
export function useDirectoryTabs({
  storageKey,
  currentDir,
  enabled = true,
  onNavigatePrimary,
}: {
  storageKey: string
  currentDir: string | null
  enabled?: boolean
  onNavigatePrimary?: (path: string) => void
}): DirectoryTabsController {
  const [state, setState] = useState<DirectoryTabsState>(() =>
    loadState(storageKey, enabled ? currentDir : null),
  )
  const [loadedKey, setLoadedKey] = useState(storageKey)

  useEffect(() => {
    if (loadedKey === storageKey) return
    setLoadedKey(storageKey)
    setState(loadState(storageKey, enabled ? currentDir : null))
  }, [currentDir, enabled, loadedKey, storageKey])

  useEffect(() => {
    if (loadedKey !== storageKey) return
    try {
      const persisted: PersistedDirectoryTabs = { version: 1, ...state }
      window.localStorage.setItem(storageKey, JSON.stringify(persisted))
    } catch {
      // localStorage 不可用时仍保留当前会话内页签
    }
  }, [loadedKey, state, storageKey])

  useEffect(() => {
    if (!enabled || currentDir === null) return
    setState((prev) => {
      const active = prev.tabs.find((tab) => tab.id === prev.activeId)
      if (!active || active.path === currentDir) return prev
      return {
        ...prev,
        tabs: prev.tabs.map((tab) =>
          tab.id === prev.activeId ? { ...tab, path: currentDir } : tab,
        ),
      }
    })
  }, [currentDir, enabled])

  const addTab = (path = '') => {
    const tab = createTab(path)
    if (state.split && state.focusedPane === 'secondary') {
      setState({ ...state, tabs: [...state.tabs, tab], secondaryId: tab.id })
      return
    }
    setState({
      ...state,
      tabs: [...state.tabs, tab],
      activeId: tab.id,
      focusedPane: state.split ? 'primary' : 'primary',
    })
    onNavigatePrimary?.(path)
  }

  const activateTab = (id: string) => {
    const tab = state.tabs.find((item) => item.id === id)
    if (!tab) return
    if (!state.split) {
      if (state.activeId !== id) {
        setState({ ...state, activeId: id, focusedPane: 'primary' })
        onNavigatePrimary?.(tab.path)
      }
      return
    }
    if (id === state.activeId) {
      setState({ ...state, focusedPane: 'primary' })
      return
    }
    if (id === state.secondaryId) {
      setState({ ...state, focusedPane: 'secondary' })
      return
    }
    if (state.focusedPane === 'secondary') {
      setState({ ...state, secondaryId: id })
    } else {
      setState({ ...state, activeId: id })
      onNavigatePrimary?.(tab.path)
    }
  }

  const closeTab = (id: string) => {
    const closing = state.tabs.find((tab) => tab.id === id)
    if (!closing) return
    if (state.tabs.length <= 1) {
      const fresh = createTab('')
      setState({
        tabs: [fresh],
        activeId: fresh.id,
        split: false,
        secondaryId: null,
        focusedPane: 'primary',
      })
      if (closing.path !== '') onNavigatePrimary?.('')
      return
    }
    const remaining = state.tabs.filter((tab) => tab.id !== id)
    let activeId = state.activeId
    let secondaryId = state.secondaryId
    let split = state.split
    let focusedPane = state.focusedPane
    let navigatePath: string | null = null

    if (secondaryId === id) {
      const replacement = remaining.find((tab) => tab.id !== activeId)
      if (split && replacement) secondaryId = replacement.id
      else {
        secondaryId = null
        split = false
        focusedPane = 'primary'
      }
    }
    if (activeId === id) {
      const replacement = remaining.find((tab) => tab.id !== secondaryId) ?? remaining[0]!
      activeId = replacement.id
      if (split && activeId === secondaryId) {
        secondaryId = null
        split = false
        focusedPane = 'primary'
      }
      if (!split) focusedPane = 'primary'
      navigatePath = replacement.path
    }
    setState({
      tabs: remaining,
      activeId,
      split,
      secondaryId: split ? secondaryId : null,
      focusedPane: split ? focusedPane : 'primary',
    })
    if (navigatePath !== null) onNavigatePrimary?.(navigatePath)
  }

  const toggleSplit = () => {
    if (state.split) {
      setState({ ...state, split: false, secondaryId: null, focusedPane: 'primary' })
      return
    }
    let tabs = state.tabs
    let secondary = tabs.find((tab) => tab.id !== state.activeId)
    if (!secondary) {
      secondary = createTab('')
      tabs = [...tabs, secondary]
    }
    setState({
      ...state,
      tabs,
      split: true,
      secondaryId: secondary.id,
      focusedPane: 'primary',
    })
  }

  const setFocusedPane = (pane: DirectoryPane) => {
    if (pane === 'secondary' && !state.split) return
    if (state.focusedPane === pane) return
    setState({ ...state, focusedPane: pane })
  }

  const navigateSecondary = (path: string) => {
    if (!state.split || !state.secondaryId) return
    setState({
      ...state,
      tabs: state.tabs.map((tab) => (tab.id === state.secondaryId ? { ...tab, path } : tab)),
    })
  }

  return {
    ...state,
    secondaryTab: state.split
      ? (state.tabs.find((tab) => tab.id === state.secondaryId) ?? null)
      : null,
    addTab,
    activateTab,
    reorder: (id, before) =>
      setState((prev) => {
        const index = prev.tabs.findIndex((t) => t.id === before)
        const from = prev.tabs.findIndex((t) => t.id === id)
        if (from < 0 || index < 0 || from === index) return prev
        const tabs = [...prev.tabs]
        tabs.splice(index, 0, ...tabs.splice(from, 1))
        return { ...prev, tabs }
      }),
    closeTab,
    toggleSplit,
    setFocusedPane,
    navigateSecondary,
  }
}

function tabLabel(path: string, rootLabel: string): string {
  const base = path.split('/').filter(Boolean).pop()
  return base ?? rootLabel
}

/** 文件夹目录页签条：多目录页签 + 新建 / 关闭 / 双目录分屏切换 */
export function DirectoryMenu({
  controller,
  children,
}: {
  controller?: DirectoryTabsController
  children?: ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="wb-icon repo-more"
          aria-label="更多文件操作"
          title="目录页签与更多操作"
        >
          <Ellipsis />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {controller && (
          <>
            <DropdownMenuItem onSelect={() => controller.addTab('')}>
              <Plus />
              新建目录页签
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={controller.toggleSplit}>
              <Columns2 />
              {controller.split ? '退出双目录视图' : '同时显示两个目录'}
            </DropdownMenuItem>
          </>
        )}
        {controller && children && <DropdownMenuSeparator />}
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function DirectoryTabsBar({
  rootLabel,
  tabs,
  activeId,
  secondaryId,
  split,
  onReorder,
  onActivate,
  onClose,
  onAdd,
  onToggleSplit,
}: {
  rootLabel: string
  tabs: DirectoryTab[]
  activeId: string
  secondaryId: string | null
  split: boolean
  onReorder: (id: string, before: string) => void
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onAdd: () => void
  onToggleSplit: () => void
}) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bar.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeId])
  if (tabs.length === 1 && !split) return null
  return (
    <div ref={bar} className="ws-dir-tabs-bar">
      <div className="ws-dir-tabs-scroll" role="tablist" aria-label={`${rootLabel}目录页签`}>
        {tabs.map((tab) => {
          const primaryActive = tab.id === activeId
          const secondaryActive = split && tab.id === secondaryId
          const active = primaryActive || secondaryActive
          const label = tabLabel(tab.path, rootLabel)
          const fullPath = tab.path ? `${rootLabel} / ${tab.path}` : rootLabel
          return (
            <div
              key={tab.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-allin-directory', tab.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('application/x-allin-directory'))
                  e.preventDefault()
              }}
              onDrop={(e) => {
                const id = e.dataTransfer.getData('application/x-allin-directory')
                if (id) {
                  e.stopPropagation()
                  e.preventDefault()
                  onReorder(id, tab.id)
                }
              }}
              className={cn('ws-dir-tab', active && 'on')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                className="ws-dir-tab-main"
                title={fullPath}
                onClick={() => onActivate(tab.id)}
              >
                <Folder size={13} />
                <span>{label}</span>
                {split && active && (
                  <span className="ws-dir-tab-side">{primaryActive ? '左' : '右'}</span>
                )}
              </button>
              <button
                type="button"
                className="ws-dir-tab-close"
                aria-label={`关闭目录页签 ${label}`}
                title="关闭目录页签"
                onClick={(event) => {
                  event.stopPropagation()
                  onClose(tab.id)
                }}
              >
                <X size={11} />
              </button>
            </div>
          )
        })}
        <button
          type="button"
          className="ws-dir-tab-add"
          aria-label="新建目录页签"
          title="新建目录页签"
          onClick={onAdd}
        >
          <Plus size={14} />
        </button>
      </div>
      <div className="ws-dir-tabs-actions">
        <button
          type="button"
          className={cn('ws-dir-split-btn', split && 'on')}
          aria-label={split ? '退出双目录视图' : '同时显示两个目录'}
          aria-pressed={split}
          title={split ? '退出双目录视图' : '同时显示两个目录'}
          onClick={onToggleSplit}
        >
          <Columns2 size={13} />
          <span>{split ? '退出分屏' : '双目录'}</span>
        </button>
      </div>
    </div>
  )
}
