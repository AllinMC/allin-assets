import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import {
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
  Columns2,
  Ellipsis,
  ChevronRight,
  Rows2,
  LayoutPanelLeft,
  LayoutGrid,
  PanelLeft,
  PanelRight,
  PanelBottom,
  RotateCcw,
  X,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@allin-assets/ui'
import { defaults, moveTab, positions, readLayout, type Layout, type Position } from '@/lib/docking'
import './workbench.css'

const names = { left: '左侧栏', center: '编辑区', right: '右侧栏', bottom: '底部' }
const icons = { left: PanelLeft, center: Columns2, right: PanelRight, bottom: PanelBottom }
type Pane = { id: string; title: string; host: HTMLDivElement; close?: () => void; hint?: string }
type State = {
  panels: Pane[]
  layout: Layout
  selected: Partial<Record<Position, string>>
  register: (pane: Pane) => () => void
  focus: (id: string) => void
  move: (id: string, pos: Position, before?: string) => void
  setDrag: (id: string) => void
  drag: string
  change: (fn: (layout: Layout) => Layout) => void
  toggleLeft: () => void
  reset: () => void
  leftOpen: boolean
}
const Context = createContext<State | null>(null)
const Visible = createContext(true)
export function usePanelVisible() {
  return useContext(Visible)
}
export function useWorkbench() {
  return useContext(Context)
}
const dragType = 'application/x-allin-workbench-tab'
function zoneOf(layout: Layout, id: string): Position {
  return positions.find((pos) => layout.zones[pos].includes(id)) ?? 'center'
}
function list(state: State, pos: Position) {
  const ids = state.layout.zones[pos]
  const items = state.panels.filter((p) => zoneOf(state.layout, p.id) === pos)
  const rank = (id: string) => (ids.includes(id) ? ids.indexOf(id) : 1000)
  return items.sort((a, b) => rank(a.id) - rank(b.id))
}
export function current(state: State, pos: Position) {
  const tabs = list(state, pos)
  return tabs.find((p) => p.id === state.selected[pos])?.id ?? tabs[0]?.id
}

/** 内容节点只创建一次。移动页签时重挂载宿主节点，编辑器的撤销栈和播放位置仍然保留。 */
export function DockPane({
  id,
  title,
  hint,
  close,
  children,
  focusKey,
}: {
  id: string
  title: string
  hint?: string
  close?: () => void
  children: ReactNode
  focusKey?: string | number
}) {
  const ctx = useWorkbench()
  const [host] = useState(() => document.createElement('div'))
  const closeRef = useRef(close)
  closeRef.current = close
  const register = ctx?.register,
    focus = ctx?.focus
  const closable = !!close
  useLayoutEffect(() => {
    host.className = 'wb-host'
    host.dataset.pane = id
    return register?.({
      id,
      title,
      hint,
      host,
      close: closable
        ? () => {
            if (
              host.querySelector('[data-unsaved=true]') &&
              !window.confirm('放弃此页签中尚未暂存的修改？')
            )
              return
            closeRef.current?.()
          }
        : undefined,
    })
  }, [register, id, host, title, hint, closable])
  useLayoutEffect(() => {
    if (focusKey !== undefined) focus?.(id)
  }, [id, focusKey, focus])
  if (!ctx) return children
  const zone = zoneOf(ctx.layout, id)
  const visible =
    (zone !== 'center' && ctx.layout.direction[zone] === 'column'
      ? !ctx.layout.collapsed.includes(id)
      : current(ctx, zone) === id) &&
    (zone !== 'right' || !ctx.layout.rightHidden) &&
    (zone !== 'bottom' || !ctx.layout.folded) &&
    (zone !== 'left' || ctx.leftOpen)
  return createPortal(<Visible.Provider value={visible}>{children}</Visible.Provider>, host)
}

export function Workbench({
  storageKey,
  children,
  leftOpen,
  onLeft,
  toggleLeft,
  resetWidth,
}: {
  storageKey: string
  children: ReactNode
  leftOpen: boolean
  toggleLeft: () => void
  onLeft: () => void
  resetWidth: () => void
}) {
  function loadLayout() {
    try {
      return readLayout(localStorage.getItem(storageKey))
    } catch {
      return defaults()
    }
  }
  const [layout, change] = useState(loadLayout)
  const [layoutKey, setLayoutKey] = useState(storageKey)
  const [panels, setPanels] = useState<Pane[]>([])
  const [selected, select] = useState<Partial<Record<Position, string>>>({})
  const [drag, setDrag] = useState('')
  if (layoutKey !== storageKey) {
    setLayoutKey(storageKey)
    change(loadLayout())
    select({ center: 'main' })
    setDrag('')
  }
  const ref = useRef({ layout, onLeft })
  ref.current = { layout, onLeft }
  const register = useCallback((pane: Pane) => {
    if (pane.id.startsWith('doc:'))
      change((l) =>
        positions.some((zone) => l.zones[zone].includes(pane.id))
          ? l
          : moveTab(l, pane.id, 'center'),
      )
    setPanels((rows) => [...rows.filter((r) => r.id !== pane.id), pane])
    return () => {
      setPanels((rows) => rows.filter((r) => r.host !== pane.host))
      if (pane.id.startsWith('doc:'))
        change((l) => {
          const pos = zoneOf(l, pane.id)
          return { ...l, zones: { ...l.zones, [pos]: l.zones[pos].filter((v) => v !== pane.id) } }
        })
    }
  }, [])
  const focus = useCallback((id: string) => {
    const zone = zoneOf(ref.current.layout, id)
    change((l) =>
      l.collapsed.includes(id) ||
      (zone === 'right' && l.rightHidden) ||
      (zone === 'bottom' && l.folded)
        ? {
            ...l,
            collapsed: l.collapsed.filter((v) => v !== id),
            folded: zone === 'bottom' ? false : l.folded,
            rightHidden: zone === 'right' ? false : l.rightHidden,
          }
        : l,
    )
    if (zone === 'left') ref.current.onLeft()
    select((s) => (s[zone] === id ? s : { ...s, [zone]: id }))
  }, [])
  const move = useCallback((id: string, pos: Position, before?: string) => {
    if (id === 'main' || id === before) return
    change((l) => {
      const next = moveTab(l, id, pos, before)
      return pos === 'bottom' &&
        (id === 'details' || id.startsWith('doc:')) &&
        l.bottom === defaults().bottom
        ? { ...next, bottom: 355 }
        : next
    })
    select((s) => ({ ...s, [pos]: id }))
    if (pos === 'left') ref.current.onLeft()
    setDrag('')
  }, [])
  const { pathname, search, state: routeState } = useLocation()
  useEffect(() => {
    function checkLeave(event: MouseEvent) {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.button !== 0 ||
        !(event.target instanceof Element)
      )
        return
      const link = event.target.closest('a')
      if (
        !link ||
        link.hasAttribute('download') ||
        link.target === '_blank' ||
        link.pathname === pathname
      )
        return
      if (
        document.querySelector('[data-unsaved=true]') &&
        !window.confirm('离开工作台会丢失未暂存的修改。确认离开？')
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    document.addEventListener('click', checkLeave, true)
    return () => document.removeEventListener('click', checkLeave, true)
  }, [pathname])
  useLayoutEffect(() => {
    if (!routeState?.openingDocument) focus('main')
  }, [pathname, search, focus, routeState])
  useEffect(() => {
    try {
      const zones = Object.fromEntries(
        positions.map((k) => [k, layout.zones[k].filter((id) => !id.startsWith('doc:'))]),
      )
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          ...layout,
          zones,
          collapsed: layout.collapsed.filter((id) => !id.startsWith('doc:')),
        }),
      )
    } catch {
      /* 本次会话继续使用内存布局 */
    }
  }, [layout, storageKey])
  useEffect(() => {
    const end = () => setDrag('')
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') end()
    }
    window.addEventListener('dragend', end)
    window.addEventListener('drop', end)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('dragend', end)
      window.removeEventListener('drop', end)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  const reset = () => {
    const next = defaults()
    next.zones.center.push(...panels.filter((p) => p.close).map((p) => p.id))
    change(next)
    select({ center: 'main' })
    onLeft()
    resetWidth()
  }
  return (
    <Context.Provider
      value={{
        panels,
        layout,
        selected,
        focus,
        move,
        register,
        drag,
        setDrag,
        change,
        reset,
        leftOpen,
        toggleLeft,
      }}
    >
      {children}
    </Context.Provider>
  )
}

function PaneMount({ pane, active }: { pane: Pane; active: boolean }) {
  const mount = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const parent = mount.current!
    parent.append(pane.host)
    return () => pane.host.remove()
  }, [pane.host])
  return (
    <div
      role="tabpanel"
      aria-label={pane.title}
      hidden={!active}
      ref={mount}
      className="wb-mount"
    />
  )
}
function LayoutMenu({ state, zone, active }: { state: State; zone: Position; active?: Pane }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="wb-icon"
          aria-label={
            names[zone] +
            (state.layout.direction[zone] === 'column' && active ? ' ' + active.title + ' ' : '') +
            '布局'
          }
          title="移动页签 / 显示面板 / 重置布局"
        >
          {zone === 'center' ? <LayoutGrid /> : <Ellipsis />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {active && active.id !== 'main' && (
          <>
            <DropdownMenuLabel className="truncate">{active.title}</DropdownMenuLabel>
            {positions
              .filter((p) => p !== zone)
              .map((pos) => {
                const Icon = icons[pos]
                return (
                  <DropdownMenuItem key={pos} onSelect={() => state.move(active.id, pos)}>
                    <Icon />
                    移到{names[pos]}
                  </DropdownMenuItem>
                )
              })}
            <DropdownMenuSeparator />
          </>
        )}
        {zone !== 'center' && (
          <>
            <DropdownMenuItem
              onSelect={() =>
                state.change((l) => ({
                  ...l,
                  direction: {
                    ...l.direction,
                    [zone]: l.direction[zone] === 'column' ? 'row' : 'column',
                  },
                }))
              }
            >
              {state.layout.direction[zone] === 'column' ? <Columns2 /> : <Rows2 />}
              {state.layout.direction[zone] === 'column' ? '切换为横向页签' : '切换为纵向折叠'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {zone === 'center' && (
          <>
            <DropdownMenuLabel>工作区布局</DropdownMenuLabel>
            {layoutCommands(state).map(({ label, icon: Icon, disabled, run }) => (
              <DropdownMenuItem key={label} disabled={disabled} onSelect={run}>
                <Icon />
                {label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuLabel>显示面板</DropdownMenuLabel>
        {positions.flatMap((pos) =>
          list(state, pos).map((p) => (
            <DropdownMenuItem key={p.id} onSelect={() => state.focus(p.id)}>
              <span className="min-w-0 flex-1 truncate">{p.title}</span>
              <small className="text-muted-foreground">{names[pos]}</small>
            </DropdownMenuItem>
          )),
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={state.reset}>
          <RotateCcw />
          重置工作区
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Sizer({ zone, state }: { zone: 'right' | 'bottom'; state: State }) {
  const vertical = zone === 'right'
  const adjust = (value: number) =>
    state.change((old) => ({
      ...old,
      [zone]: Math.max(vertical ? 240 : 138, Math.min(vertical ? 840 : 720, value)),
    }))
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const origin = vertical ? event.clientX : event.clientY
    const width = state.layout[zone]
    event.preventDefault()
    const move = (e: globalThis.PointerEvent) =>
      adjust(width + origin - (vertical ? e.clientX : e.clientY))
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }
  return (
    <div
      tabIndex={0}
      className="wb-sizer"
      role="separator"
      aria-label={'调整' + names[zone]}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      onDoubleClick={() => adjust(defaults()[zone])}
      onPointerDown={start}
      onKeyDown={(e) => {
        if (e.key === (vertical ? 'ArrowLeft' : 'ArrowUp')) adjust(state.layout[zone] + 24)
        if (e.key === (vertical ? 'ArrowRight' : 'ArrowDown')) adjust(state.layout[zone] - 24)
      }}
    />
  )
}

function layoutCommands(state: State) {
  const layout = state.layout
  const horizontal = layout.direction.left === 'row'
  return [
    { label: '切换左侧栏', icon: PanelLeft, pressed: state.leftOpen, run: state.toggleLeft },
    {
      label: horizontal ? '纵向折叠' : '横向页签',
      icon: LayoutPanelLeft,
      run: () =>
        state.change((old) => ({
          ...old,
          direction: {
            ...old.direction,
            left: horizontal ? 'column' : 'row',
            right: horizontal ? 'column' : 'row',
          },
        })),
    },
    {
      label: '切换底部面板',
      icon: PanelBottom,
      disabled: !list(state, 'bottom').length,
      pressed: !layout.folded,
      run: () => state.change((old) => ({ ...old, folded: !old.folded })),
    },
    {
      label: '切换右侧栏',
      icon: PanelRight,
      disabled: !list(state, 'right').length,
      pressed: !layout.rightHidden,
      run: () => state.change((old) => ({ ...old, rightHidden: !old.rightHidden })),
    },
  ]
}

function LayoutSwitches({ state }: { state: State }) {
  return (
    <div className="wb-layout-tools" role="group" aria-label="工作区布局">
      {layoutCommands(state).map(({ label, icon: Icon, disabled, pressed, run }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          title={label}
          disabled={disabled}
          aria-pressed={pressed}
          className="wb-icon"
          onClick={run}
        >
          <Icon />
        </button>
      ))}
    </div>
  )
}

function singleMain(state: State) {
  const center = list(state, 'center')
  return center.length === 1 && center[0]?.id === 'main'
}

/** 只有主页面时，布局工具与页面操作共用一行；多页签时跟随编辑区页签条。 */
export function PageLayoutTools() {
  const state = useWorkbench()
  if (!state || !singleMain(state)) return null
  return (
    <div className="wb-page-tools">
      <LayoutSwitches state={state} />
      <div className="wb-menu">
        <LayoutMenu state={state} zone="center" />
      </div>
    </div>
  )
}

export function DockArea({
  zone,
  inlineHeader = false,
}: {
  zone: Position
  inlineHeader?: boolean
}) {
  const state = useWorkbench()!
  const [over, setOver] = useState<string | null>(null)
  const tabs = list(state, zone)
  const active = tabs.find((p) => p.id === current(state, zone))
  const folded = zone === 'bottom' && state.layout.folded
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    bar.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active?.id])
  const receive = (e: DragEvent, before = '') => {
    if (!state.drag || !e.dataTransfer.types.includes(dragType)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    if (e.type === 'drop') {
      state.move(state.drag, zone, before)
      state.setDrag('')
      setOver(null)
    } else setOver(before)
  }
  useEffect(() => {
    if (!state.drag) setOver(null)
  }, [state.drag])
  if (!tabs.length && !state.drag && zone !== 'left') return null
  const vertical = zone !== 'center' && state.layout.direction[zone] === 'column'
  const hidden = zone === 'right' && state.layout.rightHidden && !state.drag
  const size =
    zone === 'right'
      ? { width: 'min(' + state.layout.right + 'px, 44%)' }
      : zone === 'bottom'
        ? { height: folded ? 35 : 'min(' + state.layout.bottom + 'px, 54%)' }
        : undefined
  return (
    <section
      data-zone={zone}
      aria-label={names[zone]}
      style={{ ...size, display: hidden ? 'none' : undefined }}
      className={
        'wb-area wb-' +
        zone +
        (state.drag && over !== null ? ' wb-over' : '') +
        (folded ? ' wb-folded' : '')
      }
      onDragOver={(e) => receive(e)}
      onDrop={(e) => receive(e)}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
      }}
    >
      {active && (zone === 'right' || (zone === 'bottom' && !folded)) && (
        <Sizer zone={zone} state={state} />
      )}
      {vertical ? (
        <div className={'wb-stack' + (folded ? ' folded' : '')}>
          {zone === 'bottom' && (
            <div className="wb-stack-top wb-head">
              <button
                type="button"
                onClick={() => state.change((l) => ({ ...l, folded: !l.folded }))}
              >
                {folded ? <ChevronUp /> : <ChevronDown />}底部面板
              </button>
              <LayoutMenu state={state} zone={zone} active={active} />
            </div>
          )}
          {tabs.map((tab) => {
            const open = !state.layout.collapsed.includes(tab.id)
            return (
              <div
                className={
                  'wb-section ' +
                  (open ? 'expanded ' : '') +
                  (state.drag && over === tab.id ? 'wb-insert' : '')
                }
                key={tab.id}
                data-part={tab.id}
              >
                <div
                  className="wb-section-title wb-head"
                  draggable
                  data-tab={tab.id}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(dragType, tab.id)
                    e.dataTransfer.effectAllowed = 'move'
                    state.setDrag(tab.id)
                  }}
                  onDragOver={(e) => receive(e, tab.id)}
                  onDrop={(e) => receive(e, tab.id)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    e.currentTarget
                      .querySelector<HTMLButtonElement>('.wb-menu button')
                      ?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }))
                  }}
                >
                  <button
                    type="button"
                    className="wb-fold"
                    title={tab.hint ?? tab.title}
                    aria-expanded={open}
                    onClick={() =>
                      state.change((l) => ({
                        ...l,
                        collapsed: open
                          ? [...l.collapsed, tab.id]
                          : l.collapsed.filter((id) => id !== tab.id),
                      }))
                    }
                  >
                    {open ? <ChevronDown /> : <ChevronRight />}
                    <span>{tab.title}</span>
                  </button>
                  {tab.close && (
                    <button
                      type="button"
                      className="wb-icon"
                      aria-label={'关闭 ' + tab.title}
                      onClick={tab.close}
                    >
                      <X />
                    </button>
                  )}
                  <div className="wb-menu">
                    <LayoutMenu state={state} zone={zone} active={tab} />
                  </div>
                </div>
                <PaneMount pane={tab} active={open && !folded} />
              </div>
            )
          })}
        </div>
      ) : (
        <>
          {!(inlineHeader && singleMain(state)) && (
            <div className="wb-head">
              <div
                className="wb-tabs"
                ref={bar}
                role="tablist"
                aria-label={names[zone] + '页签'}
                onWheel={(e) => {
                  if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth)
                    e.currentTarget.scrollLeft += e.deltaY
                }}
              >
                {tabs.map((tab) => (
                  <div
                    className={'wb-tab' + (state.drag && over === tab.id ? ' wb-insert' : '')}
                    key={tab.id}
                    data-tab={tab.id}
                    draggable={tab.id !== 'main'}
                    onDragStart={(e) => {
                      if (tab.id === 'main') return
                      e.dataTransfer.setData(dragType, tab.id)
                      e.dataTransfer.effectAllowed = 'move'
                      state.setDrag(tab.id)
                    }}
                    onDragOver={(e) => receive(e, tab.id)}
                    onDrop={(e) => receive(e, tab.id)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      state.focus(tab.id)
                      const trigger = e.currentTarget
                        .closest('.wb-head')
                        ?.querySelector<HTMLButtonElement>('.wb-menu button')
                      requestAnimationFrame(() =>
                        trigger?.dispatchEvent(
                          new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }),
                        ),
                      )
                    }}
                  >
                    <button
                      role="tab"
                      type="button"
                      aria-selected={tab === active && !folded}
                      title={tab.hint ?? tab.title}
                      onClick={() => {
                        if (zone === 'center' || tab !== active || folded)
                          return state.focus(tab.id)
                        if (zone === 'left') state.toggleLeft()
                        else if (zone === 'right')
                          state.change((old) => ({ ...old, rightHidden: true }))
                        else state.change((old) => ({ ...old, folded: true }))
                      }}
                      onAuxClick={(e) => {
                        if (e.button === 1) tab.close?.()
                      }}
                      onKeyDown={(e) => {
                        const i = tabs.indexOf(tab)
                        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                          const n =
                            (i + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length
                          e.preventDefault()
                          if (e.altKey && tab.id !== 'main')
                            state.move(
                              tab.id,
                              zone,
                              e.key === 'ArrowLeft' ? tabs[n]?.id : tabs[n + 1]?.id,
                            )
                          else {
                            state.focus(tabs[n]!.id)
                            bar.current
                              ?.querySelectorAll<HTMLButtonElement>('[role=tab]')
                              [n]?.focus()
                          }
                        }
                      }}
                    >
                      <span>{tab.title}</span>
                    </button>
                    {tab.close && (
                      <button
                        type="button"
                        className="wb-icon wb-close"
                        title="关闭页签"
                        aria-label={'关闭 ' + tab.title}
                        onClick={tab.close}
                      >
                        <X />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {zone === 'bottom' && (
                <button
                  className="wb-icon"
                  aria-label={folded ? '展开底部面板' : '收起底部面板'}
                  onClick={() => state.change((l) => ({ ...l, folded: !l.folded }))}
                >
                  {folded ? <ChevronUp /> : <ChevronDown />}
                </button>
              )}
              {zone === 'center' && <LayoutSwitches state={state} />}
              <div className="wb-menu">
                <LayoutMenu state={state} zone={zone} active={active} />
              </div>
            </div>
          )}
          {tabs.map((pane) => (
            <PaneMount key={pane.id} pane={pane} active={pane === active && !folded} />
          ))}
        </>
      )}
      {!tabs.length && zone === 'left' && (
        <button className="wb-empty" onClick={state.reset}>
          恢复默认布局
        </button>
      )}
      {state.drag && (
        <div className="wb-target">
          <ArrowDownToLine size={17} />
          {names[zone]}
        </div>
      )}
    </section>
  )
}

export function MainDock({
  title,
  children,
  inlineHeader,
}: {
  title: string
  children: ReactNode
  inlineHeader: boolean
}) {
  const state = useWorkbench()!
  const active = current(state, 'center')

  return (
    <div className="ds-main wb-main">
      <div className="wb-columns">
        <div className="wb-editor">
          <DockArea zone="center" inlineHeader={inlineHeader} />
          <DockPane id="main" title={title}>
            <div className="ds-main-body" data-active={active === 'main'}>
              {children}
            </div>
          </DockPane>
          <DockArea zone="bottom" />
        </div>
        <DockArea zone="right" />
      </div>
    </div>
  )
}

type Activity = 'changes' | 'history' | 'review'
function ActivityContent({ render, id }: { render: (value: Activity) => ReactNode; id: Activity }) {
  const visible = usePanelVisible()
  return visible ? render(id) : null
}
export function ActivityPanes({
  children,
  counts,
}: {
  children: (value: Activity) => ReactNode
  counts: Record<Activity, number>
}) {
  const ctx = useWorkbench()
  const [tab, select] = useState<Activity | null>(null)
  const items = { changes: '变更', history: '历史', review: '审批' }
  const ids = Object.keys(items) as Activity[]
  if (!ctx)
    return (
      <div className="ws-drawer">
        <div className="ws-drawer-head">
          {ids.map((id) => (
            <button
              key={id}
              className={'ws-drawer-tab ' + (id === tab ? 'on' : '')}
              onClick={() => select(tab === id ? null : id)}
            >
              {items[id]} {counts[id]}
            </button>
          ))}
        </div>
        {tab && children(tab)}
      </div>
    )
  return (
    <>
      {ids.map((id) => (
        <DockPane key={id} id={id} title={items[id] + ' ' + counts[id]}>
          <ActivityContent render={children} id={id} />
        </DockPane>
      ))}
    </>
  )
}
