import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, LogOut, Monitor, Moon, Search, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, Outlet, useMatch, useNavigate } from 'react-router-dom'
import { api, ApiError } from '@allin-assets/api-client'
import {
  Button,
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
import { TokenDialog } from '@/components/token-dialog'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase()
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase()
}

export function AppShell() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, retry: false })
  const [searchOpen, setSearchOpen] = useState(false)
  const [tokensOpen, setTokensOpen] = useState(false)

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

  const user = meQuery.data.user
  const orgName = orgQuery.data?.org.name ?? orgSlug
  const repoName = repoQuery.data?.repo.name ?? repoSlug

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
                  <div className="text-[11px] font-normal text-muted-foreground">{user.email}</div>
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
