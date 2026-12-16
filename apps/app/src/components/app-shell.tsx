import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Boxes,
  Check,
  ChevronDown,
  FolderKanban,
  Home,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Search,
  Sun,
  Users,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { api, ApiError } from '@allin-assets/api-client'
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
import { SearchEverywhere } from '@/components/ide/search-everywhere'
import { MembersDialog } from '@/components/members-dialog'
import { TokenDialog } from '@/components/token-dialog'
import { useIsMobile } from '@/lib/use-media-query'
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
  const isMobile = useIsMobile()
  const { theme, setTheme } = useTheme()
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, retry: false })
  const [searchOpen, setSearchOpen] = useState(false)
  const [tokensOpen, setTokensOpen] = useState(false)
  const [orgMenuOpen, setOrgMenuOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      return window.localStorage.getItem('allin:sidebar') !== '0'
    } catch {
      return true
    }
  })
  const orgMenuRef = useRef<HTMLDivElement>(null)

  const repoMatch = useMatch('/o/:org/r/:repo')
  const orgMatch = useMatch('/o/:org')
  const orgSlug = repoMatch?.params.org ?? orgMatch?.params.org
  const repoSlug = repoMatch?.params.repo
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

  useEffect(() => {
    try {
      window.localStorage.setItem('allin:sidebar', sidebarOpen ? '1' : '0')
    } catch {
      // 忽略本地存储不可用
    }
  }, [sidebarOpen])

  // 双击 Shift（以及 ⌘K / Ctrl+K）唤起 Search Everywhere
  useEffect(() => {
    let lastShiftAt = 0
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'Shift' &&
        !event.repeat &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        const now = Date.now()
        if (now - lastShiftAt <= 450) {
          setSearchOpen(true)
          lastShiftAt = 0
        } else {
          lastShiftAt = now
        }
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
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
    setOrgMenuOpen(false)
  }, [location.pathname, location.search])

  const notAuthed =
    meQuery.isError && meQuery.error instanceof ApiError && meQuery.error.status === 401
  if (notAuthed) return <Navigate to="/login" replace />

  async function handleLogout() {
    try {
      await api.logout()
    } catch {
      // 会话可能已失效，直接清理本地状态
    }
    queryClient.clear()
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
              <Link to="/" className="ide-brand" aria-label="返回组织总览">
                <span className="ide-logo">A</span>
                <span className="ide-brand-text">AllinAssets</span>
              </Link>
              <span className="ide-tb-div ide-hide-mobile" />
              <div className="ide-crumbs ide-tb-crumbs">
                {orgSlug && repoSlug ? (
                  <>
                    <Link to="/" className="ide-hide-mobile">
                      组织总览
                    </Link>
                    <span className="csep ide-hide-mobile">›</span>
                    <Link to={`/o/${orgSlug}`} className="ide-hide-mobile">
                      {orgName}
                    </Link>
                    <span className="csep ide-hide-mobile">›</span>
                    <b>{repoName}</b>
                  </>
                ) : orgSlug ? (
                  <>
                    <Link to="/">组织总览</Link>
                    <span className="csep">›</span>
                    <b>{orgName}</b>
                  </>
                ) : (
                  <b>组织总览</b>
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

        <div className="ide-body">
          <Outlet />
        </div>

        <SearchEverywhere open={searchOpen} onClose={() => setSearchOpen(false)} />
        <TokenDialog open={tokensOpen} onOpenChange={setTokensOpen} />
      </div>
    )
  }

  const railRepoHref = repoMatch
    ? `/o/${orgSlug}/r/${repoSlug}`
    : activeOrgSlug && activeRepos[0]
      ? `/o/${activeOrgSlug}/r/${activeRepos[0].slug}`
      : activeOrgSlug
        ? `/o/${activeOrgSlug}`
        : '/'
  const orgHref = activeOrgSlug ? `/o/${activeOrgSlug}` : '/'
  const memberCount = popoverMembersQuery.data?.items.length

  return (
    <div className="ds-app">
      <nav className="ds-rail" aria-label="主导航">
        <Link to="/" className="ds-rail-logo" aria-label="AllinAssets 首页">
          <span className="ide-logo">A</span>
        </Link>
        <div className="ds-rail-main">
          <Link
            to="/"
            className={cn('ds-rail-btn', location.pathname === '/' && 'active')}
            aria-label="组织总览"
            title="组织总览"
          >
            <Home size={17} />
          </Link>
          <Link
            to={orgHref}
            className={cn('ds-rail-btn', !!orgMatch && 'active')}
            aria-label="组织"
            title="组织"
          >
            <FolderKanban size={17} />
          </Link>
          <Link
            to={railRepoHref}
            className={cn('ds-rail-btn', !!repoMatch && 'active')}
            aria-label="仓库工作台"
            title="仓库工作台"
          >
            <Boxes size={17} />
          </Link>
          <button
            type="button"
            className="ds-rail-btn"
            onClick={() => setSearchOpen(true)}
            aria-label="搜索"
            title="搜索（⌘K）"
          >
            <Search size={17} />
          </button>
        </div>
        <div className="ds-rail-bottom">
          <ThemeMenu />
          <button
            type="button"
            className="ds-rail-btn"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
            title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          >
            {sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeft size={17} />}
          </button>
        </div>
      </nav>

      {sidebarOpen && (
        <aside className="ds-sidebar" aria-label="工作区侧边栏">
          <div className="ds-side-head">
            <span className="ds-side-title">工作区</span>
            <button
              type="button"
              className="ds-side-icon"
              onClick={() => setSidebarOpen(false)}
              aria-label="收起侧边栏"
            >
              <PanelLeftClose size={15} />
            </button>
          </div>

          <div className="ds-side-scroll">
            <Link to="/" className={cn('ds-side-link', location.pathname === '/' && 'active')}>
              <Home size={14} />
              <span>组织总览</span>
            </Link>

            <div className="ds-side-section">我的组织</div>
            {memberships.length === 0 ? (
              <div className="ds-side-empty">
                还没有加入组织
                <Link to="/" className="ds-side-empty-link">
                  去组织总览创建
                </Link>
              </div>
            ) : (
              memberships.map((membership) => (
                <div key={membership.slug}>
                  <Link
                    to={`/o/${membership.slug}`}
                    className={cn('ds-org-row', membership.slug === orgSlug && 'active')}
                  >
                    <span className="ds-org-avatar">{letterOf(membership.name)}</span>
                    <span className="ds-org-text">
                      <span className="ds-org-name">{membership.name}</span>
                      <span className="ds-org-meta">
                        /{membership.slug} · {ROLE_LABEL[membership.role]}
                      </span>
                    </span>
                  </Link>

                  {membership.slug === activeOrgSlug && (
                    <div className="ds-repo-list">
                      {reposQuery.isLoading ? (
                        <div className="ds-side-empty">正在加载仓库…</div>
                      ) : activeRepos.length === 0 ? (
                        <div className="ds-side-empty">还没有仓库</div>
                      ) : (
                        activeRepos.map((item) => (
                          <Link
                            key={item.slug}
                            to={`/o/${membership.slug}/r/${item.slug}`}
                            className={cn(
                              'ds-repo-row',
                              orgSlug === membership.slug && repoSlug === item.slug && 'active',
                            )}
                          >
                            <Boxes size={13} />
                            <span className="ds-repo-name">{item.name}</span>
                            <span className="ds-rev">r{item.latestRevision}</span>
                          </Link>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="ds-side-foot" ref={orgMenuRef}>
            {orgMenuOpen && (
              <div className="ds-org-pop" role="dialog" aria-label="组织与账号">
                <div className="ds-pop-org">
                  <span className="ds-org-avatar ds-avatar-lg">
                    {activeOrg ? letterOf(activeOrg.name) : letterOf(user.displayName)}
                  </span>
                  <div className="ds-pop-org-main">
                    <div className="ds-pop-org-name">{activeOrg?.name ?? '还没有组织'}</div>
                    <div className="ds-pop-org-sub">
                      {activeOrg
                        ? `组织 · ${memberCount ?? '…'} 名成员 · ${ROLE_LABEL[activeOrg.role]}`
                        : user.email}
                    </div>
                  </div>
                </div>

                {activeOrg ? (
                  <div className="ds-pop-actions">
                    <Link
                      to={`/o/${activeOrg.slug}`}
                      className="ds-pop-action"
                      onClick={() => setOrgMenuOpen(false)}
                    >
                      <FolderKanban size={13} /> 组织页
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
                      <Home size={13} /> 组织总览
                    </Link>
                  </div>
                )}

                <div className="ds-pop-divider" />
                <div className="ds-pop-label">切换组织</div>
                <div className="ds-pop-org-list">
                  {memberships.map((membership) => (
                    <Link
                      key={membership.slug}
                      to={`/o/${membership.slug}`}
                      className={cn(
                        'ds-pop-org-item',
                        membership.slug === activeOrgSlug && 'active',
                      )}
                      onClick={() => setOrgMenuOpen(false)}
                    >
                      <span className="ds-org-avatar ds-avatar-sm">
                        {letterOf(membership.name)}
                      </span>
                      <span className="ds-pop-org-item-name">{membership.name}</span>
                      <span className="ds-pop-org-item-role">{ROLE_LABEL[membership.role]}</span>
                      {membership.slug === activeOrgSlug && <Check size={13} />}
                    </Link>
                  ))}
                  <Link to="/" className="ds-pop-org-item" onClick={() => setOrgMenuOpen(false)}>
                    <span className="ds-pop-org-item-icon">
                      <Home size={13} />
                    </span>
                    <span className="ds-pop-org-item-name">组织总览</span>
                  </Link>
                </div>

                <div className="ds-pop-divider" />
                <div className="ds-pop-account">
                  <span style={{ fontWeight: 600, color: 'var(--ide-text)' }}>
                    {user.displayName}
                  </span>
                  <span>{user.email}</span>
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
      )}

      <div className="ds-main">
        <div className="ds-main-body">
          <Outlet />
        </div>
      </div>

      <SearchEverywhere open={searchOpen} onClose={() => setSearchOpen(false)} />
      <TokenDialog open={tokensOpen} onOpenChange={setTokensOpen} />
      {activeOrg && (
        <MembersDialog
          open={membersOpen}
          onOpenChange={setMembersOpen}
          org={activeOrg.slug}
          canManage={can(activeOrg.role, 'member.manage')}
        />
      )}
    </div>
  )
}
