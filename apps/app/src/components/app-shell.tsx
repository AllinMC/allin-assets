import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ChevronDown,
  FolderGit2,
  FolderKanban,
  GitBranch,
  Inbox,
  LayoutGrid,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  Sun,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, Outlet, useMatch, useNavigate } from 'react-router-dom'
import { api, ApiError, type User } from '@allin-assets/api-client'
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  StatusBar,
  StatusBarItem,
  useTheme,
  WindowTitleBar,
  type Theme,
} from '@allin-assets/ui'
import { SearchEverywhere } from '@/components/ide/search-everywhere'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase()
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase()
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="切换主题（浅色 / 深色 / 跟随系统）">
          <Icon size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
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
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, retry: false })
  const [searchOpen, setSearchOpen] = useState(false)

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
  const submissionsQuery = useQuery({
    queryKey: ['submissions', orgSlug ?? '', repoSlug ?? ''],
    queryFn: () => api.submissions(orgSlug ?? '', repoSlug ?? ''),
    enabled: authed && !!orgSlug && !!repoSlug,
  })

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

  const user: User = meQuery.data.user
  const orgName = orgQuery.data?.org.name ?? orgSlug
  const repoName = repoQuery.data?.repo.name ?? repoSlug
  const latestRevision = repoQuery.data?.repo.latestRevision
  const pendingCount = (submissionsQuery.data?.items ?? []).filter(
    (item) => item.status === 'in_review',
  ).length
  const repoBase = orgSlug && repoSlug ? `/o/${orgSlug}/r/${repoSlug}` : null

  return (
    <div className="ide-app">
      <WindowTitleBar
        left={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="主菜单">
                  <Menu size={14} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                <DropdownMenuItem onSelect={() => navigate('/')}>
                  <LayoutGrid size={13} />
                  组织总览
                </DropdownMenuItem>
                {orgSlug && (
                  <DropdownMenuItem onSelect={() => navigate(`/o/${orgSlug}`)}>
                    <FolderKanban size={13} />
                    {orgName}
                  </DropdownMenuItem>
                )}
                {repoBase && (
                  <DropdownMenuItem onSelect={() => navigate(repoBase)}>
                    <FolderGit2 size={13} />
                    {repoName}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void handleLogout()}>
                  <LogOut size={13} />
                  退出登录
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Link to="/" className="ide-brand">
              <span className="ide-logo">A</span>
              <span className="ide-hide-narrow">AllinAssets</span>
            </Link>
            <span className="ide-tb-div" />

            {repoBase ? (
              <>
                <Link to={`/o/${orgSlug}`} className="ide-widget ide-hide-narrow">
                  <FolderKanban size={13} />
                  <span className="ide-widget-text">{orgName}</span>
                </Link>
                <span className="ide-muted ide-hide-narrow">/</span>
                <Link to={repoBase} className="ide-widget">
                  <FolderGit2 size={13} />
                  <b className="ide-widget-text">{repoName}</b>
                </Link>
                <span className="ide-tb-div" />
                <span className="ide-widget" title="主线（线性修订历史）">
                  <GitBranch size={13} />
                  <span className="ide-mono ide-hide-narrow">main</span>
                  {latestRevision !== undefined && (
                    <Badge variant="outline" className="ide-rev-chip">
                      r{latestRevision}
                    </Badge>
                  )}
                </span>
              </>
            ) : orgSlug ? (
              <Link to={`/o/${orgSlug}`} className="ide-widget">
                <FolderKanban size={13} />
                <b className="ide-widget-text">{orgName}</b>
                <ChevronDown size={10} />
              </Link>
            ) : (
              <span className="ide-widget">
                <LayoutGrid size={13} />
                组织总览
              </span>
            )}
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
              aria-label="Search Everywhere"
            >
              <Search size={14} />
            </Button>
            {repoBase && (
              <Link to={`${repoBase}?view=review`} className="ide-widget" aria-label="提交与审批">
                <Inbox size={13} />
                <span className="ide-hide-narrow">审批</span>
                {pendingCount > 0 && (
                  <Badge variant="outline" className="cnt">
                    {pendingCount}
                  </Badge>
                )}
              </Link>
            )}
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="账号">
                  <span className="ide-avatar">{initials(user.displayName)}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>我的账号</DropdownMenuLabel>
                <DropdownMenuItem disabled>{user.email}</DropdownMenuItem>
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

      <StatusBar
        left={
          repoBase ? (
            <>
              <StatusBarItem>
                <GitBranch size={12} /> main
              </StatusBarItem>
              <StatusBarItem>
                <Check size={12} /> 已同步
              </StatusBarItem>
              <StatusBarItem>
                <Inbox size={12} />
                {pendingCount > 0 ? `${pendingCount} 个待审批` : '没有待审批'}
              </StatusBarItem>
            </>
          ) : (
            <StatusBarItem>
              <LayoutGrid size={12} /> 组织总览
            </StatusBarItem>
          )
        }
        right={
          <>
            <StatusBarItem className="ide-mono ide-optional">UTF-8</StatusBarItem>
            <StatusBarItem className="ide-mono ide-optional">LF</StatusBarItem>
            <StatusBarItem className="ide-optional">AllinAssets 0.7</StatusBarItem>
          </>
        }
      />

      <SearchEverywhere open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}
