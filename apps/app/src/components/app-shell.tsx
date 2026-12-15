import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Boxes, ChevronDown, LayoutGrid, LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type Theme } from '@allin-assets/ui'
import { Link, Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { api, ApiError, type Membership, type User } from '@allin-assets/api-client'
import { ROLE_LABEL } from '@/lib/permissions'
import { cn } from '@allin-assets/ui'
import { Badge } from '@allin-assets/ui'
import { Button } from '@allin-assets/ui'
import { DotPattern } from '@allin-assets/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@allin-assets/ui'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@allin-assets/ui'
import { Skeleton } from '@allin-assets/ui'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase()
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase()
}

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-violet-500/25">
        <Boxes className="size-4.5" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold tracking-tight">AllinAssets</span>
        <span className="text-[11px] text-muted-foreground">资产管理平台</span>
      </span>
    </Link>
  )
}

function OrgSwitcher({ orgs, currentOrg }: { orgs: Membership[]; currentOrg?: string }) {
  const navigate = useNavigate()
  return (
    <Select
      value={currentOrg ?? ''}
      onValueChange={(slug) => {
        if (slug) navigate(`/o/${slug}`)
      }}
    >
      <SelectTrigger className="h-9 w-full bg-background/40" aria-label="切换组织">
        <SelectValue placeholder="选择组织…" />
      </SelectTrigger>
      <SelectContent>
        {orgs.map((org) => (
          <SelectItem key={org.slug} value={org.slug}>
            <span className="flex flex-1 items-center justify-between gap-2">
              <span className="truncate">{org.name}</span>
              <span className="text-[10px] text-muted-foreground">{ROLE_LABEL[org.role]}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const icon = theme === 'light' ? <Sun /> : theme === 'dark' ? <Moon /> : <Monitor />
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="切换主题（浅色 / 深色 / 跟随系统）">
          {icon}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
          <DropdownMenuRadioItem value="light">
            <Sun />
            浅色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon />
            深色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <Monitor />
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
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, retry: false })

  const orgMatch = useMatch('/o/:org/*')
  const currentOrg = orgMatch?.params.org

  const loading = meQuery.isLoading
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

  let user: User | undefined
  let orgs: Membership[] = []
  if (meQuery.data) {
    user = meQuery.data.user
    orgs = meQuery.data.orgs
  }

  const navItems = [
    { to: '/', label: '组织总览', icon: LayoutGrid, active: location.pathname === '/' },
    ...(currentOrg
      ? [
          {
            to: `/o/${currentOrg}`,
            label: '仓库空间',
            icon: Boxes,
            active: location.pathname.startsWith(`/o/${currentOrg}`),
          },
        ]
      : []),
  ]

  return (
    <div className="relative min-h-screen bg-background text-foreground">
      {/* 背景装饰 */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 left-1/3 size-[520px] rounded-full bg-violet-600/15 blur-3xl" />
        <div className="absolute -right-32 bottom-0 size-[420px] rounded-full bg-fuchsia-500/10 blur-3xl" />
        <DotPattern className="absolute inset-0 size-full text-foreground/[0.06] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
      </div>

      {/* 桌面侧栏 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar/85 backdrop-blur-xl md:flex">
        <div className="flex h-16 items-center px-5">
          <Brand />
        </div>

        <div className="flex flex-col gap-1.5 px-4 pb-2">
          <span className="px-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            当前组织
          </span>
          {orgs.length > 0 ? (
            <OrgSwitcher orgs={orgs} currentOrg={currentOrg} />
          ) : (
            <span className="px-1 text-xs text-muted-foreground">还没有加入组织</span>
          )}
        </div>

        <nav className="mt-3 flex flex-1 flex-col gap-1 px-3">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
                item.active
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
                  : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground',
              )}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex flex-col gap-2 border-t border-sidebar-border p-3">
          {loading || !user ? (
            <div className="flex items-center gap-2 p-2">
              <Skeleton className="size-8 rounded-full" />
              <div className="flex flex-1 flex-col gap-1">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-2.5 w-28" />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-2 text-left transition-colors hover:bg-sidebar-accent">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-xs font-semibold text-white">
                      {initials(user.displayName)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{user.displayName}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {user.email}
                      </span>
                    </span>
                    <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuLabel>我的账号</DropdownMenuLabel>
                  <DropdownMenuItem disabled>{user.email}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void handleLogout()}>
                    <LogOut />
                    退出登录
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <ThemeToggle />
            </div>
          )}
        </div>
      </aside>

      {/* 移动端顶栏 */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur md:hidden">
        <Brand />
        <div className="ml-auto flex items-center gap-1">
          {orgs.length > 0 && (
            <div className="w-32">
              <OrgSwitcher orgs={orgs} currentOrg={currentOrg} />
            </div>
          )}
          <ThemeToggle />
          {user && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="退出登录"
              onClick={() => void handleLogout()}
            >
              <LogOut />
            </Button>
          )}
        </div>
      </header>

      <div className="md:pl-64">
        <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-10">
          {loading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-4 w-72" />
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Skeleton className="h-36 rounded-xl" />
                <Skeleton className="h-36 rounded-xl" />
                <Skeleton className="h-36 rounded-xl" />
              </div>
            </div>
          ) : meQuery.isError ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-6">
              <p className="text-sm text-destructive">加载失败：{String(meQuery.error)}</p>
              <Button variant="outline" size="sm" onClick={() => void meQuery.refetch()}>
                重试
              </Button>
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  )
}

/** 页面里常用的小徽章：角色 */
export function RoleBadge({ role }: { role: keyof typeof ROLE_LABEL }) {
  return (
    <Badge
      variant="outline"
      className="border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-300"
    >
      {ROLE_LABEL[role]}
    </Badge>
  )
}
