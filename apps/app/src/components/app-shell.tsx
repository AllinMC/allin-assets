import { rememberVisit, repoHref } from '@/lib/repo-navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Package,
  Boxes,
  Check,
  ChevronDown,
  Copy,
  FolderKanban,
  FolderOpen,
  Home,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  MoreHorizontal,
  Moon,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Upload,
  Users,
} from 'lucide-react'
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Link, Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { api, ApiError } from '@allin-assets/api-client'
import { flushSessions, loadSession, useDraftStatus } from '@/lib/draft-session'
import { staging } from '@/lib/staging'
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  useTheme,
  WindowTitleBar,
  type Theme,
} from '@allin-assets/ui'
import { CreateRepoDialog } from '@/components/create-repo-dialog'
import { Workbench, DockArea, DockPane, MainDock } from './studio/workbench'
import { HomeDrawer } from '@/components/home-drawer'
import { SearchEverywhere } from '@/components/ide/search-everywhere'
import { LocksDialog } from '@/components/repo/locks-dialog'
import { RepoExplorerSidebar } from '@/components/repo/repo-explorer-sidebar'
import { RepoOverviewSidebar } from '@/components/repo/repo-overview-sidebar'
import { RepoUploadDialog } from '@/components/repo/repo-upload-dialog'
import { SettingsSidebar } from '@/components/settings/settings-sidebar'
import { MembersDialog } from '@/components/members-dialog'
import { TokenDialog } from '@/components/token-dialog'
import { MOBILE_QUERY, useIsMobile } from '@/lib/use-media-query'
import { can, ROLE_LABEL } from '@/lib/permissions'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase()
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase()
}

function letterOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?'
}

const MIN_SIDEBAR_WIDTH = 200
const MAX_SIDEBAR_WIDTH = 400
const DEFAULT_SIDEBAR_WIDTH = 250

function ThemeMenu() {
  const { theme, setTheme } = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="ds-rail-btn" aria-label="主题" title="主题">
          {theme === 'dark' ? (
            <Moon size={17} />
          ) : theme === 'light' ? (
            <Sun size={17} />
          ) : (
            <Monitor size={17} />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="w-36">
        <DropdownMenuLabel className="text-[11px] text-muted-foreground">主题</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
          <DropdownMenuRadioItem value="light">
            <Sun size={13} />
            浅色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon size={13} />
            深色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <Monitor size={13} />
            跟随系统
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppShell() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const narrow = useIsMobile()
  const [isMobile, setMobile] = useState(narrow)
  // 两种外壳的 Outlet 位置不同。等弹窗关闭再切换，避免丢失规则、版本选择或一次性密钥。
  useEffect(() => {
    if (isMobile === narrow) return
    // 弹窗关闭时媒体查询的 change 事件可能尚未送达。按当前视口决定，避免短暂切换外壳导致工作台重挂载。
    const syncViewport = () => setMobile(window.matchMedia(MOBILE_QUERY).matches)
    const hasDialog = () => document.querySelector('[role="dialog"],[data-unsaved=true]')
    if (!hasDialog()) {
      syncViewport()
      return
    }
    const observer = new MutationObserver(() => {
      if (!hasDialog()) {
        observer.disconnect()
        syncViewport()
      }
    })
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-unsaved'],
    })
    return () => observer.disconnect()
  }, [isMobile, narrow])
  const { theme, setTheme } = useTheme()
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, retry: false })
  const [searchOpen, setSearchOpen] = useState(false)
  const [tokensOpen, setTokensOpen] = useState(false)
  const [createRepoOpen, setCreateRepoOpen] = useState(false)
  const [repoUploadOpen, setRepoUploadOpen] = useState(false)
  const [repoLocksOpen, setRepoLocksOpen] = useState(false)
  const [orgMenuOpen, setOrgMenuOpen] = useState(false)
  const [orgSubOpen, setOrgSubOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      return window.localStorage.getItem('allin:sidebar') !== '0'
    } catch {
      return true
    }
  })
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const raw = Number(window.localStorage.getItem('allin:sidebar-width'))
      return raw >= MIN_SIDEBAR_WIDTH && raw <= MAX_SIDEBAR_WIDTH ? raw : DEFAULT_SIDEBAR_WIDTH
    } catch {
      return DEFAULT_SIDEBAR_WIDTH
    }
  })
  const orgMenuRef = useRef<HTMLDivElement>(null)
  const resizeStateRef = useRef<{
    startX: number
    startWidth: number
    wasCollapsed: boolean
  } | null>(null)

  const settingsActive =
    location.pathname === '/settings' || location.pathname.startsWith('/settings/')
  const legacyPath = location.pathname.startsWith('/o/')
  const ignorePathMatch = legacyPath || settingsActive
  const rawOverviewMatch = useMatch('/:org/:repo')
  const rawWorkspaceMatch = useMatch('/:org/:repo/assets')
  const rawStagingMatch = useMatch('/:org/:repo/staging')
  const rawOrgPathMatch = useMatch('/:org')
  const overviewMatch = ignorePathMatch ? null : rawOverviewMatch
  const workspaceMatch = ignorePathMatch ? null : rawWorkspaceMatch
  const stagingMatch = ignorePathMatch ? null : rawStagingMatch
  const orgPathMatch = ignorePathMatch ? null : rawOrgPathMatch
  const explorerContextMatch = workspaceMatch ?? stagingMatch
  const repoContextMatch = overviewMatch ?? workspaceMatch ?? stagingMatch
  const orgSlug = repoContextMatch?.params.org ?? orgPathMatch?.params.org
  const repoSlug = repoContextMatch?.params.repo
  const authed = !!meQuery.data

  const orgQuery = useQuery({
    queryKey: ['org', orgSlug],
    queryFn: () => api.org(orgSlug ?? ''),
    enabled: authed && !!orgSlug,
  })
  const repoQuery = useQuery({
    queryKey: ['repo', orgSlug, repoSlug],
    queryFn: () => api.repo(orgSlug ?? '', repoSlug ?? ''),
    enabled: authed && !!orgSlug && !!repoSlug,
  })

  const scope = orgSlug && repoSlug ? orgSlug + '/' + repoSlug : ''
  const draftKey =
    meQuery.data && explorerContextMatch && scope && repoQuery.data
      ? meQuery.data.user.id + ':' + repoQuery.data.repo.id
      : ''
  const local = useDraftStatus()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let alive = true
    if (!draftKey) {
      staging.restore('', undefined)
      return
    }
    void loadSession(draftKey, scope).then((session) => {
      if (alive) staging.restore(scope, draftKey, session.snapshot)
    })
    return () => {
      alive = false
    }
  }, [draftKey, scope, retry])
  const memberships = meQuery.data?.orgs ?? []
  const activeOrg = memberships.find((item) => item.slug === orgSlug) ?? memberships[0] ?? null
  const activeOrgSlug = activeOrg?.slug ?? ''

  const reposQuery = useQuery({
    queryKey: ['repos', activeOrgSlug],
    queryFn: () => api.repos(activeOrgSlug),
    enabled: authed && !!activeOrgSlug,
  })
  const activeRepos = reposQuery.data?.items ?? []
  const popoverMembersQuery = useQuery({
    queryKey: ['members', activeOrgSlug],
    queryFn: () => api.members(activeOrgSlug),
    enabled: authed && !!activeOrgSlug && orgMenuOpen,
  })
  const repoMembersQuery = useQuery({
    queryKey: ['members', orgSlug ?? ''],
    queryFn: () => api.members(orgSlug ?? ''),
    enabled: authed && !!orgSlug && !!repoSlug && repoLocksOpen,
  })
  const repoRole = orgQuery.data?.role ?? activeOrg?.role ?? null
  const canUploadRepo = !!orgSlug && !!repoSlug && can(repoRole, 'repo.write')
  const canForceRepoLock = can(repoRole, 'lock.force')
  const repoMemberNames = new Map(
    (repoMembersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
  )

  useEffect(() => {
    try {
      window.localStorage.setItem('allin:sidebar', sidebarOpen ? '1' : '0')
    } catch {
      // 忽略本地存储不可用
    }
  }, [sidebarOpen])

  useEffect(() => {
    try {
      window.localStorage.setItem('allin:sidebar-width', String(sidebarWidth))
    } catch {
      // 忽略本地存储不可用
    }
  }, [sidebarWidth])

  // 双击 Shift（以及 ⌘K / Ctrl+K）唤起 Search Everywhere；⌘B / Ctrl+B 收起 / 展开侧边栏
  useEffect(() => {
    let lastShiftAt = 0
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      if (
        document.querySelector(
          '[data-slot="dialog-content"], [aria-modal="true"], [role="menu"][data-state="open"], .acm-menu',
        )
      ) {
        lastShiftAt = 0
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')
          event.preventDefault()
        return
      }
      if (
        event.key === 'Shift' &&
        !event.repeat &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        const now = Date.now()
        if (now - lastShiftAt <= 450) {
          setOrgMenuOpen(false)
          setSearchOpen(true)
          lastShiftAt = 0
        } else {
          lastShiftAt = now
        }
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOrgMenuOpen(false)
        setSearchOpen(true)
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        setSidebarOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // 组织菜单：点击外部或 Esc 关闭，路由切换时自动关闭
  useEffect(() => {
    if (!orgMenuOpen) return
    const handleDown = (event: MouseEvent) => {
      if (!orgMenuRef.current?.contains(event.target as Node)) setOrgMenuOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOrgMenuOpen(false)
    }
    document.addEventListener('mousedown', handleDown)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleDown)
      window.removeEventListener('keydown', handleKey)
    }
  }, [orgMenuOpen])

  useEffect(() => {
    if (!orgMenuOpen) setOrgSubOpen(false)
  }, [orgMenuOpen])

  useEffect(() => {
    setOrgMenuOpen(false)
    setOrgSubOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    setRepoUploadOpen(false)
    setRepoLocksOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (orgSlug && repoSlug && repoQuery.data)
      rememberVisit(
        queryClient,
        orgSlug,
        repoSlug,
        stagingMatch ? 'staging' : workspaceMatch ? 'workspace' : 'overview',
        location.search,
      )
  }, [
    orgSlug,
    repoSlug,
    repoQuery.data,
    queryClient,
    location.search,
    stagingMatch,
    workspaceMatch,
  ])
  const notAuthed =
    meQuery.isError && meQuery.error instanceof ApiError && meQuery.error.status === 401
  if (notAuthed)
    return (
      <Navigate
        to="/login"
        state={{ from: location.pathname + location.search + location.hash }}
        replace
      />
    )

  async function handleLogout() {
    if (
      !(await flushSessions()) &&
      !window.confirm('有暂存内容未能同步到服务端。退出会丢失未保存的修改，确认退出？')
    )
      return
    try {
      await api.logout()
    } catch {
      // 会话可能已失效，直接清理本地状态
    }
    queryClient.clear()
    staging.clearAll()
    navigate('/login', { replace: true })
  }

  if (meQuery.isLoading) {
    return (
      <div className="ide-app">
        <div className="ide-body" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <span className="ide-hint">正在加载工作区…</span>
        </div>
      </div>
    )
  }

  if (meQuery.isError) {
    return (
      <div className="ide-app">
        <div
          className="ide-body"
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <span className="ide-hint">加载失败：{String(meQuery.error)}</span>
          <Button variant="outline" size="sm" onClick={() => void meQuery.refetch()}>
            重试
          </Button>
        </div>
      </div>
    )
  }

  if (!meQuery.data) return null

  const waiting =
    scope && !repoQuery.isError && (!draftKey || local?.key !== draftKey || !local.loaded)
  const loading = (
    <div className="repo-loading" role="status">
      正在打开仓库…
    </div>
  )
  const content =
    waiting && !overviewMatch ? (
      <main className="grid h-full place-items-center text-sm">
        {local?.key === draftKey && local?.error ? (
          <div role="alert">
            {local.error} <Button onClick={() => setRetry((n) => n + 1)}>重试</Button>
            <Button variant="outline" onClick={() => navigate('/')}>
              返回首页
            </Button>
          </div>
        ) : (
          '正在恢复我的暂存…'
        )}
      </main>
    ) : (
      <Suspense fallback={loading}>
        <Outlet key={scope} />
      </Suspense>
    )
  const user = meQuery.data.user
  const orgName = orgQuery.data?.org.name ?? orgSlug
  const repoName = repoQuery.data?.repo.name ?? repoSlug

  // 手机端暂时保留旧外壳，等待单独设计
  if (isMobile) {
    return (
      <div className="ide-app">
        <WindowTitleBar
          left={
            <>
              <Link to="/" className="ide-brand" aria-label="返回概览">
                <img className="ide-logo" src="/allin-assets.png" alt="" />
                <span className="ide-brand-text">AllinAssets</span>
              </Link>
              <span className="ide-tb-div ide-hide-mobile" />
              <div className="ide-crumbs ide-tb-crumbs">
                {orgSlug && repoSlug ? (
                  <>
                    <Link to="/" className="ide-hide-mobile">
                      概览
                    </Link>
                    <span className="csep ide-hide-mobile">›</span>
                    <Link to={`/${orgSlug}`} className="ide-hide-mobile">
                      {orgName}
                    </Link>
                    <span className="csep ide-hide-mobile">›</span>
                    <b>{repoName}</b>
                  </>
                ) : orgSlug ? (
                  <>
                    <Link to="/">概览</Link>
                    <span className="csep">›</span>
                    <b>{orgName}</b>
                  </>
                ) : (
                  <b>{settingsActive ? '设置' : '概览'}</b>
                )}
              </div>
            </>
          }
          center={
            <Button
              variant="outline"
              className="ide-tb-search"
              onClick={() => setSearchOpen(true)}
              aria-label="Search Everywhere"
            >
              <Search size={13} />
              <span>搜索文件、修订、审批…</span>
              <span className="kbd">⌘K</span>
            </Button>
          }
          right={
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                className="ide-tb-search-trigger"
                onClick={() => setSearchOpen(true)}
                aria-label="搜索"
              >
                <Search size={15} />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="账号与设置">
                    <span className="ide-avatar">{initials(user.displayName)}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel>
                    <div>{user.displayName}</div>
                    <div className="text-[11px] font-normal text-muted-foreground">
                      {user.email}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                    主题
                  </DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={theme}
                    onValueChange={(value) => setTheme(value as Theme)}
                  >
                    <DropdownMenuRadioItem value="light">
                      <Sun size={13} />
                      浅色
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="dark">
                      <Moon size={13} />
                      深色
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="system">
                      <Monitor size={13} />
                      跟随系统
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setTokensOpen(true)}>
                    <KeyRound size={13} />
                    访问令牌
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void handleLogout()}>
                    <LogOut size={13} />
                    退出登录
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />

        <div className="ide-body">{content}</div>

        <SearchEverywhere open={searchOpen} onClose={() => setSearchOpen(false)} />
        <TokenDialog open={tokensOpen} onOpenChange={setTokensOpen} />
      </div>
    )
  }

  const recent = queryClient.getQueryData<string>(['recent-repo', activeOrgSlug])
  const railRepo =
    repoSlug ?? activeRepos.find((r) => r.slug === recent)?.slug ?? activeRepos[0]?.slug
  const railRepoHref =
    activeOrgSlug && railRepo ? repoHref(queryClient, activeOrgSlug, railRepo, 'overview') : '/'
  const railExplorerHref =
    activeOrgSlug && railRepo ? repoHref(queryClient, activeOrgSlug, railRepo, 'workspace') : '/'
  const memberCount = popoverMembersQuery.data?.items.length
  const hasOrgContext = !!(orgSlug || activeOrgSlug)
  const orgSettingsHref = hasOrgContext ? `/${orgSlug ?? activeOrgSlug}?tab=settings` : '/settings'

  const handleRepoCopy = async () => {
    if (!orgSlug || !repoSlug) return
    try {
      await navigator.clipboard.writeText(`${orgSlug}/${repoSlug}`)
      toast.success('已复制仓库路径')
    } catch {
      toast.error('复制失败')
    }
  }

  const handleRepoRefresh = () => {
    if (!orgSlug || !repoSlug) return
    for (const key of [
      ['repo', orgSlug, repoSlug],
      ['tree', orgSlug, repoSlug],
      ['commits', orgSlug, repoSlug],
      ['diff', orgSlug, repoSlug],
      ['submissions', orgSlug, repoSlug],
      ['locks', orgSlug, repoSlug],
    ] as const) {
      void queryClient.invalidateQueries({ queryKey: [...key] })
    }
    toast.success('已刷新仓库数据')
  }

  const clampSidebarWidth = (width: number) =>
    Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, width))

  const handleResizeMove = (event: PointerEvent) => {
    const state = resizeStateRef.current
    if (!state) return
    const dx = event.clientX - state.startX
    if (state.wasCollapsed) {
      if (dx > 6) {
        setSidebarOpen(true)
        setSidebarWidth(clampSidebarWidth(dx))
      }
    } else {
      setSidebarWidth(clampSidebarWidth(state.startWidth + dx))
    }
  }

  const endResize = () => {
    if (!resizeStateRef.current) return
    resizeStateRef.current = null
    document.body.classList.remove('ds-resizing')
    window.removeEventListener('pointermove', handleResizeMove)
    window.removeEventListener('pointerup', endResize)
    window.removeEventListener('pointercancel', endResize)
  }

  const startResize = (event: ReactPointerEvent<HTMLElement>, wasCollapsed: boolean) => {
    event.preventDefault()
    event.stopPropagation()
    resizeStateRef.current = {
      startX: event.clientX,
      startWidth: wasCollapsed ? 0 : sidebarWidth,
      wasCollapsed,
    }
    document.body.classList.add('ds-resizing')
    window.addEventListener('pointermove', handleResizeMove)
    window.addEventListener('pointerup', endResize)
    window.addEventListener('pointercancel', endResize)
  }

  const handleRailClick = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    if (target.closest('a, button, [role="separator"]')) return
    setSidebarOpen((open) => !open)
  }

  return (
    <Workbench
      key={user.id + '/' + (orgSlug ?? activeOrgSlug)}
      storageKey={
        'allin:workbench:v1:' +
        user.id +
        ':' +
        (orgSlug ?? activeOrgSlug) +
        '/' +
        (explorerContextMatch ? repoSlug : 'home')
      }
      leftOpen={sidebarOpen}
      onLeft={() => setSidebarOpen(true)}
      toggleLeft={() => setSidebarOpen((open) => !open)}
      resetWidth={() => setSidebarWidth(250)}
    >
      <div className="ds-app">
        <nav className="ds-rail" aria-label="主导航" onClick={handleRailClick}>
          <button
            type="button"
            className="ds-rail-logo ds-rail-toggle"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
            title={sidebarOpen ? '收起侧边栏 (Ctrl B)' : '展开侧边栏 (Ctrl B)'}
          >
            <span className="ds-logo-mark">
              <img className="ide-logo" src="/allin-assets.png" alt="" />
            </span>
            <span className="ds-logo-toggle">
              {sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeft size={17} />}
            </span>
          </button>
          <div className="ds-rail-main">
            <Link
              to={activeOrgSlug ? '/' + activeOrgSlug : '/'}
              className={cn(
                'ds-rail-btn',
                (location.pathname === '/' || !!orgPathMatch) && 'active',
              )}
              aria-label="我的资源包"
              title="我的资源包与暂存"
            >
              <Package size={18} />
            </Link>
            <Link
              to={railRepoHref}
              className={cn('ds-rail-btn', !!overviewMatch && 'active')}
              aria-label="仓库概览"
              title="仓库概览"
            >
              <Boxes size={17} />
            </Link>
            <Link
              to={railExplorerHref}
              className={cn('ds-rail-btn', !!explorerContextMatch && 'active')}
              aria-label="资源管理器"
              title="资源管理器"
            >
              <FolderOpen size={17} />
            </Link>
            <button
              type="button"
              className={cn('ds-rail-btn', searchOpen && 'active')}
              onClick={() => setSearchOpen(true)}
              aria-label="搜索"
              title="搜索（⌘K）"
            >
              <Search size={17} />
            </button>
          </div>
          <div className="ds-rail-bottom">
            <ThemeMenu />
            <Link
              to="/settings"
              className={cn('ds-rail-btn', settingsActive && 'active')}
              aria-label="设置"
              title="设置"
            >
              <Settings size={17} />
            </Link>
          </div>
        </nav>

        {!sidebarOpen && (
          <div
            className="ds-rail-edge"
            role="separator"
            aria-orientation="vertical"
            aria-label="拖动展开侧边栏"
            title="拖动展开并调整侧边栏"
            onPointerDown={(event) => startResize(event, true)}
          />
        )}

        <aside
          className="ds-sidebar"
          aria-label={
            settingsActive
              ? '设置侧边栏'
              : stagingMatch
                ? '暂存区侧边栏'
                : workspaceMatch
                  ? '资源管理器侧边栏'
                  : overviewMatch
                    ? '仓库概览侧边栏'
                    : '首页侧边栏'
          }
          style={{
            display: sidebarOpen ? undefined : 'none',
            width: sidebarWidth,
            flexBasis: sidebarWidth,
          }}
        >
          <div
            className="ds-side-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="调整侧边栏宽度"
            title="拖动调整侧边栏宽度"
            onPointerDown={(event) => startResize(event, false)}
          />
          <div className="ds-side-head">
            <span className="ds-side-title">
              {settingsActive
                ? '设置'
                : stagingMatch
                  ? '暂存区'
                  : workspaceMatch
                    ? '资源管理器'
                    : overviewMatch
                      ? (orgQuery.data?.org.name ?? orgSlug ?? '素材仓库')
                      : orgPathMatch
                        ? (orgQuery.data?.org.name ?? orgSlug ?? '组织首页')
                        : '首页'}
            </span>
            {overviewMatch ? (
              <div className="ds-side-actions">
                {canUploadRepo && (
                  <button
                    type="button"
                    className="ds-side-head-btn"
                    onClick={() => setRepoUploadOpen(true)}
                    aria-label="上传资源并提交"
                    title="上传资源并提交"
                  >
                    <Upload size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="ds-side-head-btn"
                  onClick={() => setSearchOpen(true)}
                  aria-label="搜索素材"
                  title="搜索素材（⌘K）"
                >
                  <Search size={15} />
                </button>
                <Link
                  to={`/${orgSlug ?? ''}/${repoSlug ?? ''}/assets`}
                  className="ds-side-head-btn"
                  aria-label="进入工作台"
                  title="进入工作台"
                >
                  <FolderOpen size={15} />
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="ds-side-head-btn"
                      aria-label="更多仓库操作"
                      title="更多操作"
                    >
                      <MoreHorizontal size={16} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    {canUploadRepo && (
                      <DropdownMenuItem onSelect={() => setRepoUploadOpen(true)}>
                        <Upload size={13} /> 上传资源并提交…
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => setRepoLocksOpen(true)}>
                      <Lock size={13} /> 管理文件锁…
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void handleRepoCopy()}>
                      <Copy size={13} /> 复制仓库路径
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={handleRepoRefresh}>
                      <RefreshCw size={13} /> 刷新仓库数据
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : workspaceMatch || stagingMatch ? (
              <div className="ds-side-actions">
                <button
                  type="button"
                  className="ds-side-head-btn"
                  onClick={() => setSearchOpen(true)}
                  aria-label="搜索素材"
                  title="搜索素材（⌘K）"
                >
                  <Search size={15} />
                </button>
                <Link
                  to={orgSettingsHref}
                  className="ds-side-head-btn"
                  aria-label="组织设置"
                  title="组织设置"
                >
                  <Settings size={15} />
                </Link>
              </div>
            ) : settingsActive ? (
              <Link
                to={activeOrg ? `/${activeOrg.slug}` : '/'}
                className="ds-side-head-btn"
                aria-label="返回组织首页"
                title="返回组织首页"
              >
                <Home size={15} />
              </Link>
            ) : (
              <div className="ds-side-actions">
                <button
                  type="button"
                  className="ds-side-head-btn"
                  onClick={() => setSearchOpen(true)}
                  aria-label="搜索"
                  title="搜索（⌘K）"
                >
                  <Search size={15} />
                </button>
                <Link
                  to={orgSettingsHref}
                  className="ds-side-head-btn"
                  aria-label={hasOrgContext ? '组织设置' : '设置'}
                  title={hasOrgContext ? '组织设置' : '设置'}
                >
                  <Settings size={15} />
                </Link>
              </div>
            )}
          </div>

          {!settingsActive && !explorerContextMatch && (
            <HomeDrawer
              orgSlug={orgSlug}
              activeOrgSlug={activeOrgSlug}
              selectedRepo={repoSlug}
              canCreateRepo={can(activeOrg?.role, 'repo.create')}
              onCreateRepo={() => setCreateRepoOpen(true)}
            />
          )}
          {settingsActive ? (
            <DockPane id="settings" title="设置">
              <SettingsSidebar />
            </DockPane>
          ) : explorerContextMatch ? (
            <RepoExplorerSidebar key={scope} org={orgSlug ?? ''} repo={repoSlug ?? ''} />
          ) : overviewMatch ? (
            <RepoOverviewSidebar
              key={scope}
              org={orgSlug ?? ''}
              repo={repoSlug ?? ''}
              repoName={repoName ?? ''}
            />
          ) : null}
          <DockArea zone="left" />
          <div className="ds-side-foot" ref={orgMenuRef}>
            {orgMenuOpen && (
              <div className="ds-org-pop" role="dialog" aria-label="组织与账号">
                <div className="ds-pop-org">
                  <span className="ds-org-avatar ds-avatar-lg">
                    {activeOrg ? letterOf(activeOrg.name) : letterOf(user.displayName)}
                  </span>
                  <div className="ds-pop-org-main">
                    <div className="ds-pop-org-name-row">
                      <div className="ds-pop-org-name">{activeOrg?.name ?? '还没有组织'}</div>
                      {activeOrg && (
                        <span className="ds-pop-role">{ROLE_LABEL[activeOrg.role]}</span>
                      )}
                    </div>
                    <div className="ds-pop-org-sub">
                      {activeOrg ? (
                        <>
                          <span>组织</span>
                          <span className="ds-pop-dot">·</span>
                          <span>{memberCount ?? '…'} 名成员</span>
                          <span className="ds-pop-dot">·</span>
                          <span>{activeRepos.length} 个仓库</span>
                        </>
                      ) : (
                        user.email
                      )}
                    </div>
                  </div>
                </div>

                {activeOrg ? (
                  <div className="ds-pop-actions">
                    <Link
                      to={`/${activeOrg.slug}`}
                      className="ds-pop-action"
                      onClick={() => setOrgMenuOpen(false)}
                    >
                      <Home size={13} /> 组织首页
                    </Link>
                    <button
                      type="button"
                      className="ds-pop-action"
                      onClick={() => {
                        setOrgMenuOpen(false)
                        setMembersOpen(true)
                      }}
                    >
                      <Users size={13} /> 成员管理
                    </button>
                  </div>
                ) : (
                  <div className="ds-pop-actions">
                    <Link to="/" className="ds-pop-action" onClick={() => setOrgMenuOpen(false)}>
                      <Home size={13} /> 首页
                    </Link>
                  </div>
                )}

                {memberships.length > 0 && (
                  <>
                    <div className="ds-pop-divider" />
                    <button
                      type="button"
                      className={cn('ds-pop-item ds-pop-switch', orgSubOpen && 'open')}
                      aria-expanded={orgSubOpen}
                      onClick={() => setOrgSubOpen((open) => !open)}
                    >
                      <FolderKanban size={14} />
                      <span style={{ flex: 1 }}>切换组织</span>
                      <span className="ds-pop-switch-count">{memberships.length}</span>
                      <ChevronDown
                        size={14}
                        className={cn('ds-pop-chevron', orgSubOpen && 'open')}
                      />
                    </button>
                    {orgSubOpen && (
                      <div className="ds-pop-sub" role="menu" aria-label="选择组织">
                        <div className="ds-pop-label">我的组织</div>
                        <div className="ds-pop-org-list">
                          {memberships.map((membership) => (
                            <Link
                              key={membership.slug}
                              to={`/${membership.slug}`}
                              className={cn(
                                'ds-pop-org-item',
                                membership.slug === activeOrgSlug && 'active',
                              )}
                              onClick={() => {
                                setOrgMenuOpen(false)
                                setOrgSubOpen(false)
                              }}
                            >
                              <span className="ds-org-avatar ds-avatar-sm">
                                {letterOf(membership.name)}
                              </span>
                              <span className="ds-pop-org-item-name">{membership.name}</span>
                              <span className="ds-pop-org-item-role">
                                {ROLE_LABEL[membership.role]}
                              </span>
                              {membership.slug === activeOrgSlug && <Check size={13} />}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="ds-pop-divider" />
                <div className="ds-pop-label">个人账号</div>
                <div className="ds-pop-account">
                  <span className="ds-pop-account-avatar">{initials(user.displayName)}</span>
                  <div className="ds-pop-account-main">
                    <span className="ds-pop-account-name">{user.displayName}</span>
                    <span className="ds-pop-account-email">{user.email}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="ds-pop-item"
                  onClick={() => {
                    setOrgMenuOpen(false)
                    setTokensOpen(true)
                  }}
                >
                  <KeyRound size={14} /> 访问令牌
                </button>
                <button
                  type="button"
                  className="ds-pop-item danger"
                  onClick={() => void handleLogout()}
                >
                  <LogOut size={14} /> 退出登录
                </button>
              </div>
            )}

            <button
              type="button"
              className="ds-org-chip"
              aria-expanded={orgMenuOpen}
              aria-label="组织与账号"
              onClick={() => setOrgMenuOpen((open) => !open)}
            >
              <span className="ds-org-avatar">
                {activeOrg ? letterOf(activeOrg.name) : letterOf(user.displayName)}
              </span>
              <span className="ds-org-chip-text">
                <span className="ds-org-chip-name">{activeOrg?.name ?? user.displayName}</span>
                <span className="ds-org-chip-sub">
                  {activeOrg ? '组织' : '个人账号'}
                  {activeOrgSlug ? ` · ${activeRepos.length} 个仓库` : ''}
                </span>
              </span>
              <ChevronDown
                size={14}
                style={{
                  flex: '0 0 auto',
                  color: 'var(--ide-muted)',
                  transform: orgMenuOpen ? 'rotate(180deg)' : 'none',
                }}
              />
            </button>
          </div>
        </aside>
        <MainDock
          inlineHeader={!!repoContextMatch || !!orgPathMatch}
          title={
            settingsActive
              ? '设置'
              : stagingMatch
                ? '暂存区'
                : workspaceMatch
                  ? new URLSearchParams(location.search).get('view') === 'git'
                    ? '版本管理'
                    : new URLSearchParams(location.search).get('view') === 'review'
                      ? '审批中心'
                      : '资源管理器'
                  : overviewMatch
                    ? '仓库概览'
                    : (orgName ?? '组织首页')
          }
        >
          {content}
        </MainDock>

        {overviewMatch && orgSlug && repoSlug && (
          <>
            <RepoUploadDialog
              open={repoUploadOpen}
              onOpenChange={setRepoUploadOpen}
              org={orgSlug}
              repo={repoSlug}
            />
            <LocksDialog
              open={repoLocksOpen}
              onOpenChange={setRepoLocksOpen}
              org={orgSlug}
              repo={repoSlug}
              canWrite={canUploadRepo}
              canForce={canForceRepoLock}
              currentUserId={user.id}
              memberNames={repoMemberNames}
            />
          </>
        )}

        <SearchEverywhere open={searchOpen} onClose={() => setSearchOpen(false)} />
        <TokenDialog open={tokensOpen} onOpenChange={setTokensOpen} />
        {activeOrgSlug && (
          <CreateRepoDialog
            open={createRepoOpen}
            onOpenChange={setCreateRepoOpen}
            org={orgSlug ?? activeOrgSlug}
            orgName={orgQuery.data?.org.name ?? activeOrg?.name}
          />
        )}
        {activeOrg && (
          <MembersDialog
            open={membersOpen}
            onOpenChange={setMembersOpen}
            org={activeOrg.slug}
            canManage={can(activeOrg.role, 'member.manage')}
          />
        )}
      </div>
    </Workbench>
  )
}
