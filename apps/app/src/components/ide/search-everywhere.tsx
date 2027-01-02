import { useQuery } from '@tanstack/react-query'
import {
  Box,
  File as FileIcon,
  FileImage,
  FileText,
  FolderGit2,
  FolderKanban,
  GitBranch,
  GitCommitHorizontal,
  Inbox,
  LayoutGrid,
  Moon,
  Music,
  Search,
  Sun,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import { api } from '@allin-assets/api-client'
import { formatBytes, formatTime, previewKind, STATUS_META } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import {
  DialogClose,
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  useTheme,
} from '@allin-assets/ui'

interface SearchResult {
  key: string
  group: string
  title: string
  subtitle?: string
  icon: ReactNode
  /** 参与匹配的文本（含标题与补充信息） */
  keywords: string
  run: () => void
}

type SearchTab = 'all' | 'files' | 'revisions' | 'submissions' | 'repos' | 'actions'

const SEARCH_TABS: { id: SearchTab; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'files', label: '文件' },
  { id: 'revisions', label: '修订' },
  { id: 'submissions', label: '审批' },
  { id: 'repos', label: '仓库与组织' },
  { id: 'actions', label: '操作' },
]

const SEARCH_TAB_GROUPS: Record<Exclude<SearchTab, 'all'>, string[]> = {
  files: ['文件'],
  revisions: ['修订'],
  submissions: ['提交与审批'],
  repos: ['仓库', '组织'],
  actions: ['操作'],
}

function entryIcon(path: string): ReactNode {
  const kind = previewKind(path)
  if (kind === 'image') return <FileImage size={13} />
  if (kind === 'audio') return <Music size={13} />
  if (kind === 'model') return <Box size={13} />
  if (kind === 'other' && /\.(txt|md|json|ya?ml|xml|csv|log|ini)$/i.test(path))
    return <FileText size={13} />
  return <FileIcon size={13} />
}

/**
 * Search Everywhere（双击 Shift / ⌘K）：
 * 聚合搜索当前组织/仓库的文件、修订、审批单、仓库、组织与常用操作。
 */
export function SearchEverywhere({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [tab, setTab] = useState<SearchTab>('all')
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const location = useLocation()
  const ignoreRouteMatch =
    location.pathname === '/settings' ||
    location.pathname.startsWith('/settings/') ||
    location.pathname.startsWith('/o/')
  const rawWorkspaceMatch = useMatch('/:org/:repo/assets')
  const rawStagingMatch = useMatch('/:org/:repo/staging')
  const rawOverviewMatch = useMatch('/:org/:repo')
  const rawOrgMatch = useMatch('/:org')
  const workspaceMatch = ignoreRouteMatch ? null : (rawWorkspaceMatch ?? rawStagingMatch)
  const overviewMatch = ignoreRouteMatch ? null : rawOverviewMatch
  const orgMatch = ignoreRouteMatch ? null : rawOrgMatch
  const org = workspaceMatch?.params.org ?? overviewMatch?.params.org ?? orgMatch?.params.org
  const repo = workspaceMatch?.params.repo ?? overviewMatch?.params.repo

  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, enabled: open })
  const orgQuery = useQuery({
    queryKey: ['org', org],
    queryFn: () => api.org(org ?? ''),
    enabled: open && !!org,
  })
  const membersQuery = useQuery({
    queryKey: ['members', org],
    queryFn: () => api.members(org ?? ''),
    enabled: open && !!org,
  })
  const reposQuery = useQuery({
    queryKey: ['repos', org],
    queryFn: () => api.repos(org ?? ''),
    enabled: open && !!org,
  })
  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org ?? '', repo ?? ''),
    enabled: open && !!org && !!repo,
  })
  const latestRev = repoQuery.data?.repo.latestRevision ?? 0
  const treeQuery = useQuery({
    queryKey: ['tree', org, repo, latestRev],
    queryFn: () => api.tree(org ?? '', repo ?? '', latestRev),
    enabled: open && !!org && !!repo && latestRev > 0,
  })
  const commitsQuery = useQuery({
    queryKey: ['commits', org, repo],
    queryFn: () => api.commits(org ?? '', repo ?? '', 100),
    enabled: open && !!org && !!repo,
  })
  const submissionsQuery = useQuery({
    queryKey: ['submissions', org, repo],
    queryFn: () => api.submissions(org ?? '', repo ?? ''),
    enabled: open && !!org && !!repo,
  })

  // 每次打开重置输入与选中项
  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
    setTab('all')
    listRef.current?.scrollTo(0, 0)
  }, [open])

  // 从任意位置跳转到当前仓库工作台（资源管理器的深层视图）
  const repoHref = (extra?: Record<string, string>) => {
    if (!org || !repo) return '/'
    const params = new URLSearchParams(extra)
    return `/${org}/${repo}/assets${params.toString() ? `?${params.toString()}` : ''}`
  }

  const results = useMemo<SearchResult[]>(() => {
    const list: SearchResult[] = []
    const memberNames = new Map(
      (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
    )

    if (org && repo) {
      for (const entry of treeQuery.data?.entries ?? []) {
        list.push({
          key: `file:${entry.path}`,
          group: '文件',
          title: entry.path,
          subtitle: formatBytes(entry.size),
          icon: entryIcon(entry.path),
          keywords: `file ${entry.path}`,
          run: () => navigate(repoHref({ view: 'files', file: entry.path })),
        })
      }

      for (const revision of commitsQuery.data?.items ?? []) {
        list.push({
          key: `rev:${revision.id}`,
          group: '修订',
          title: `r${revision.number} ${revision.message}`,
          subtitle: `${memberNames.get(revision.authorId) ?? revision.authorId.slice(0, 8)} · ${formatTime(revision.createdAt)}`,
          icon: <GitCommitHorizontal size={13} />,
          keywords: `commit revision r${revision.number} ${revision.message}`,
          run: () => navigate(repoHref({ view: 'git', commit: String(revision.number) })),
        })
      }

      for (const submission of submissionsQuery.data?.items ?? []) {
        list.push({
          key: `sub:${submission.id}`,
          group: '提交与审批',
          title: submission.title,
          subtitle: `${STATUS_META[submission.status].label} · r${submission.baseRevision} · ${formatTime(submission.createdAt)}`,
          icon: <Inbox size={13} />,
          keywords: `submission review ${submission.title} ${STATUS_META[submission.status].label}`,
          run: () => navigate(repoHref({ view: 'review', submission: submission.id })),
        })
      }

      list.push(
        {
          key: 'action:view-files',
          group: '操作',
          title: '打开：文件浏览',
          subtitle: '当前仓库',
          icon: <FileImage size={13} />,
          keywords: 'view files 文件浏览 仓库',
          run: () => navigate(repoHref({ view: 'files' })),
        },
        {
          key: 'action:view-review',
          group: '操作',
          title: '打开：提交与审批',
          subtitle: '当前仓库',
          icon: <Inbox size={13} />,
          keywords: 'view review submissions 提交 审批',
          run: () => navigate(repoHref({ view: 'review' })),
        },
        {
          key: 'action:products',
          group: '操作',
          title: '成品编排与目录打包',
          subtitle: '当前仓库',
          icon: <FolderGit2 size={13} />,
          keywords: 'package zip 交付 资源包 下载',
          run: () => navigate('/' + org + '/' + repo + '?tab=products'),
        },
        {
          key: 'action:releases',
          group: '操作',
          title: '打开资源发行与 Gradle 接入',
          subtitle: '当前仓库',
          icon: <FolderGit2 size={13} />,
          keywords: 'release token 构建 令牌 密钥 发行 下载',
          run: () => navigate('/' + org + '/' + repo + '?tab=releases'),
        },
        {
          key: 'action:view-git',
          group: '操作',
          title: '打开：版本控制（图谱与提交）',
          subtitle: '当前仓库',
          icon: <GitBranch size={13} />,
          keywords: 'git version control log graph 版本控制 图谱 commit',
          run: () => navigate(repoHref({ view: 'git' })),
        },
      )
    }

    for (const item of reposQuery.data?.items ?? []) {
      if (!org) continue
      list.push({
        key: `repo:${item.id}`,
        group: '仓库',
        title: item.name,
        subtitle: `/${org}/${item.slug} · r${item.latestRevision}`,
        icon: <FolderGit2 size={13} />,
        keywords: `repo 仓库 ${item.name} ${item.slug}`,
        run: () => navigate(`/${org}/${item.slug}`),
      })
    }

    for (const membership of meQuery.data?.orgs ?? []) {
      list.push({
        key: `org:${membership.slug}`,
        group: '组织',
        title: membership.name,
        subtitle: `/${membership.slug} · ${ROLE_LABEL[membership.role]}`,
        icon: <FolderKanban size={13} />,
        keywords: `org 组织 ${membership.name} ${membership.slug}`,
        run: () => navigate(`/${membership.slug}`),
      })
    }

    list.push(
      {
        key: 'action:orgs',
        group: '操作',
        title: '我的资源包与暂存',
        icon: <LayoutGrid size={13} />,
        keywords: 'orgs home 组织总览 概览 首页 package 下载 成品',
        run: () => navigate(org ? '/' + org : '/'),
      },
      {
        key: 'action:theme-light',
        group: '操作',
        title: '切换主题：浅色',
        icon: <Sun size={13} />,
        keywords: 'theme light 主题 浅色',
        run: () => setTheme('light'),
      },
      {
        key: 'action:theme-dark',
        group: '操作',
        title: '切换主题：深色',
        icon: <Moon size={13} />,
        keywords: 'theme dark 主题 深色',
        run: () => setTheme('dark'),
      },
    )

    return list
  }, [
    org,
    repo,
    treeQuery.data,
    commitsQuery.data,
    submissionsQuery.data,
    reposQuery.data,
    meQuery.data,
    membersQuery.data,
    navigate,
    setTheme,
  ])

  const tabResults = useMemo(() => {
    if (tab === 'all') return results
    const groups = SEARCH_TAB_GROUPS[tab]
    return results.filter((item) => groups.includes(item.group))
  }, [results, tab])

  const filtered = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (tokens.length === 0) {
      // 空输入时限制条目数量，避免一次性渲染过多
      return tabResults.slice(0, 40)
    }
    return tabResults
      .filter((item) => tokens.every((token) => item.keywords.toLowerCase().includes(token)))
      .slice(0, 60)
  }, [tabResults, query])

  // 查询或分类变化后把选中项复位
  useEffect(() => {
    setActive(0)
    listRef.current?.scrollTo(0, 0)
  }, [query, tab])

  useEffect(() => {
    if (active >= filtered.length) setActive(Math.max(filtered.length - 1, 0))
  }, [filtered.length, active])

  useEffect(() => {
    if (!open) return
    const list = listRef.current
    const item = list?.querySelector<HTMLElement>(`#ide-search-item-${active}`)
    if (!list || !item) return
    const viewport = list.getBoundingClientRect()
    const box = item.getBoundingClientRect()
    if (box.top < viewport.top) list.scrollTop -= viewport.top - box.top
    if (box.bottom > viewport.bottom) list.scrollTop += box.bottom - viewport.bottom
  }, [active, open])

  if (!open) return null

  const choose = (item: SearchResult | undefined) => {
    if (!item) return
    onClose()
    item.run()
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        className="ide-search-dialog"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          inputRef.current?.focus({ preventScroll: true })
        }}
      >
        <DialogTitle className="sr-only">全局搜索</DialogTitle>
        <DialogDescription className="sr-only">
          搜索文件、修订、审批单、仓库、组织或操作
        </DialogDescription>

        <div className="ide-search-head">
          <Search size={16} />
          <Input
            ref={inputRef}
            aria-label="全局搜索"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="ide-search-results"
            aria-expanded="true"
            aria-activedescendant={filtered[active] ? `ide-search-item-${active}` : undefined}
            autoComplete="off"
            className="ide-search-input"
            value={query}
            placeholder="搜索文件、修订、审批单、仓库、组织或操作…"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActive((index) => (filtered.length ? (index + 1) % filtered.length : 0))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActive((index) =>
                  filtered.length ? (index - 1 + filtered.length) % filtered.length : 0,
                )
              } else if (event.key === 'Enter') {
                event.preventDefault()
                choose(filtered[active])
              }
            }}
          />
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="ide-search-close"
              aria-label="关闭搜索"
              title="关闭搜索 (Esc)"
            >
              <X size={16} />
            </Button>
          </DialogClose>
        </div>

        <div className="ide-search-tabs" role="tablist" aria-label="搜索类别">
          {SEARCH_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={cn('ide-search-tab', tab === item.id && 'on')}
              onClick={() => {
                setTab(item.id)
                inputRef.current?.focus({ preventScroll: true })
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div
          id="ide-search-results"
          role="listbox"
          aria-label="搜索结果"
          className="ide-search-list"
          ref={listRef}
        >
          {filtered.length === 0 ? (
            <div className="ide-search-empty">
              {query.trim() ? `没有找到与“${query.trim()}”匹配的结果` : '开始输入即可搜索'}
            </div>
          ) : (
            filtered.map((item, index) => {
              const showGroup = index === 0 || filtered[index - 1]?.group !== item.group
              return (
                <div key={item.key}>
                  {showGroup && <div className="ide-search-group">{item.group}</div>}
                  <Button
                    id={`ide-search-item-${index}`}
                    tabIndex={-1}
                    role="option"
                    aria-selected={index === active}
                    variant="ghost"
                    className={cn('ide-search-item', index === active && 'on')}
                    onMouseMove={() => {
                      if (index !== active) setActive(index)
                    }}
                    onClick={() => choose(item)}
                  >
                    <span className="ide-muted" style={{ display: 'grid', placeItems: 'center' }}>
                      {item.icon}
                    </span>
                    <span className="s-title">{item.title}</span>
                    {item.subtitle && <span className="s-sub">{item.subtitle}</span>}
                  </Button>
                </div>
              )
            })
          )}
        </div>

        <div className="ide-search-foot">
          <span>↑↓ 选择</span>
          <span>↵ 打开</span>
          <span>esc 关闭</span>
          <span className="ide-search-scope">
            当前：{orgQuery.data?.org.name ?? org ?? '—'}
            {repo ? ` / ${repo}` : ''}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
