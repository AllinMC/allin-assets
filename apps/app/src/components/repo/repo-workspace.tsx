import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowUpDown,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  GitBranch,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Lock,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  Pin,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, ApiError, objectUrl, type DiffEntry, type TreeEntry } from '@allin-assets/api-client'
import {
  Badge,
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PropertyList,
  ScrollArea,
  SearchField,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBar,
  StatusBarItem,
  ToolWindow,
} from '@allin-assets/ui'
import {
  ACTION_META,
  fileTypeLabel,
  formatBytes,
  formatTime,
  isTextPath,
  previewKind,
  STATUS_META,
} from '@/lib/format'
import { can } from '@/lib/permissions'
import { NewSubmissionDialog } from '@/components/new-submission-dialog'
import { FilePreview } from '@/components/repo/file-preview'
import { LocksDialog } from '@/components/repo/locks-dialog'
import { RepoCommitView } from '@/components/repo/repo-commit-view'
import {
  RepoFileGrid,
  RepoFileIcons,
  RepoFileTable,
  type RepoSortDir,
  type RepoSortKey,
} from '@/components/repo/repo-files-view'
import { RepoReviewView } from '@/components/repo/repo-review-view'
import { WorkspaceTree } from '@/components/repo/workspace-tree'

type AssetCat = 'model' | 'image' | 'audio' | 'text' | 'other'
type DrawerTab = 'changes' | 'history' | 'review'
type InspTab = 'preview' | 'version' | 'review'
type ViewMode = 'thumb' | 'icon' | 'list'

const EMPTY_ENTRIES: TreeEntry[] = []
const EMPTY_DIFF: DiffEntry[] = []

const CATEGORY_KEYS: AssetCat[] = ['model', 'image', 'audio', 'text', 'other']
const CATEGORY_META: Record<AssetCat, { label: string; color: string }> = {
  model: { label: '模型', color: '#8467e8' },
  image: { label: '图片', color: '#2f8fd9' },
  audio: { label: '音频', color: '#cf5a70' },
  text: { label: '文本', color: '#49a37a' },
  other: { label: '其他', color: '#8b96a7' },
}

function dirname(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

function basename(path: string): string {
  return path.split('/').pop() ?? path
}

function categoryOf(path: string): AssetCat {
  const kind = previewKind(path)
  if (kind === 'model') return 'model'
  if (kind === 'image') return 'image'
  if (kind === 'audio') return 'audio'
  if (isTextPath(path)) return 'text'
  return 'other'
}

function parseCategory(raw: string | null): 'all' | AssetCat | null {
  if (!raw) return null
  if (raw === 'all') return 'all'
  if ((CATEGORY_KEYS as string[]).includes(raw)) return raw as AssetCat
  return null
}

/** 仓库工作台（桌面端 / Web）：资源管理器（目录 / 分类 / 多视图 / 预览）+ 版本管理（修订 / 变更 / 历史 / 审批） */
export function RepoWorkspace() {
  const { org: orgSlug = '', repo: repoSlug = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()

  const orgQuery = useQuery({
    queryKey: ['org', orgSlug],
    queryFn: () => api.org(orgSlug),
    enabled: !!orgSlug,
  })
  const repoQuery = useQuery({
    queryKey: ['repo', orgSlug, repoSlug],
    queryFn: () => api.repo(orgSlug, repoSlug),
    enabled: !!orgSlug && !!repoSlug,
  })
  const membersQuery = useQuery({
    queryKey: ['members', orgSlug],
    queryFn: () => api.members(orgSlug),
    enabled: !!orgSlug,
  })
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me })
  const commitsQuery = useQuery({
    queryKey: ['commits', orgSlug, repoSlug],
    queryFn: () => api.commits(orgSlug, repoSlug, 100),
    enabled: !!orgSlug && !!repoSlug,
  })
  const submissionsQuery = useQuery({
    queryKey: ['submissions', orgSlug, repoSlug],
    queryFn: () => api.submissions(orgSlug, repoSlug),
    enabled: !!orgSlug && !!repoSlug,
  })
  const locksQuery = useQuery({
    queryKey: ['locks', orgSlug, repoSlug],
    queryFn: () => api.locks(orgSlug, repoSlug),
    enabled: !!orgSlug && !!repoSlug,
  })

  const viewParam = searchParams.get('view')
  const dirParam = searchParams.get('dir') ?? ''
  const catParam = parseCategory(searchParams.get('cat'))
  const fileParam = searchParams.get('file')
  const revParamRaw = searchParams.get('rev')
  const revParam = revParamRaw ? Number(revParamRaw) : undefined
  const commitParamRaw = searchParams.get('commit')
  const commitParam = commitParamRaw ? Number(commitParamRaw) : undefined
  const reviewParam = searchParams.get('submission')

  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const revCandidate = revParam ?? commitParam
  const viewRev = revCandidate && revCandidate > 0 && revCandidate <= latest ? revCandidate : latest

  const treeQuery = useQuery({
    queryKey: ['tree', orgSlug, repoSlug, viewRev],
    queryFn: () => api.tree(orgSlug, repoSlug, viewRev),
    enabled: !!orgSlug && !!repoSlug && viewRev > 0,
  })
  const latestTreeQuery = useQuery({
    queryKey: ['tree', orgSlug, repoSlug, latest],
    queryFn: () => api.tree(orgSlug, repoSlug, latest),
    enabled: !!orgSlug && !!repoSlug && latest > 0,
  })
  const diffFrom = Math.max(viewRev - 1, 0)
  const diffQuery = useQuery({
    queryKey: ['diff', orgSlug, repoSlug, diffFrom, viewRev],
    queryFn: () => api.diff(orgSlug, repoSlug, diffFrom, viewRev),
    enabled: !!orgSlug && !!repoSlug && viewRev > 0,
  })
  const reviewDetailQuery = useQuery({
    queryKey: ['submission', orgSlug, repoSlug, reviewParam],
    queryFn: () => api.submission(orgSlug, repoSlug, reviewParam ?? ''),
    enabled: !!reviewParam && !!orgSlug && !!repoSlug,
  })

  const entries = treeQuery.data?.entries ?? EMPTY_ENTRIES
  const diffEntries = diffQuery.data?.entries ?? EMPTY_DIFF
  const revisions = commitsQuery.data?.items ?? []
  const submissions = submissionsQuery.data?.items ?? []
  const locks = locksQuery.data?.items ?? []
  const authorNames = useMemo(
    () =>
      new Map(
        (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
      ),
    [membersQuery.data],
  )
  const lockedPaths = useMemo(() => new Set(locks.map((lock) => lock.path)), [locks])
  const statusByPath = useMemo(
    () => new Map(diffEntries.map((entry) => [entry.path, entry.action])),
    [diffEntries],
  )

  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarOverlay, setSidebarOverlay] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [viewerPath, setViewerPath] = useState<string | null>(null)
  const [locksOpen, setLocksOpen] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('thumb')
  const [sortKey, setSortKey] = useState<RepoSortKey>('name')
  const [sortDir, setSortDir] = useState<RepoSortDir>('asc')
  const [searchQuery, setSearchQuery] = useState('')
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(() =>
    viewParam === 'review' ? 'review' : viewParam === 'git' ? 'history' : 'changes',
  )
  const [drawerOpen, setDrawerOpen] = useState(true)
  const [inspTab, setInspTab] = useState<InspTab>('preview')
  const [commitDetailRev, setCommitDetailRev] = useState<number | null>(null)
  const [commitSelectedPath, setCommitSelectedPath] = useState<string | null>(null)
  const [commitDialogOpen, setCommitDialogOpen] = useState(false)

  const commitDetail = commitDetailRev
    ? (revisions.find((item) => item.number === commitDetailRev) ?? null)
    : null
  const commitDiffFrom = Math.max((commitDetailRev ?? 1) - 1, 0)
  const commitDiffQuery = useQuery({
    queryKey: ['diff', orgSlug, repoSlug, commitDiffFrom, commitDetailRev],
    queryFn: () => api.diff(orgSlug, repoSlug, commitDiffFrom, commitDetailRev ?? 1),
    enabled: commitDialogOpen && commitDetailRev !== null && !!orgSlug && !!repoSlug,
  })
  const commitDiffEntries = commitDiffQuery.data?.entries ?? EMPTY_DIFF
  const commitSelectedEntry =
    commitDiffEntries.find((entry) => entry.path === commitSelectedPath) ??
    commitDiffEntries[0] ??
    null

  // URL 上的 view 参数（来自 Search Everywhere 或旧链接）映射到底部抽屉
  useEffect(() => {
    if (viewParam === 'review') setDrawerTab('review')
    else if (viewParam === 'git') setDrawerTab('history')
    else if (viewParam === 'files') setDrawerTab('changes')
  }, [viewParam])

  // Esc 关闭浮层侧边栏
  useEffect(() => {
    if (!sidebarOverlay) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOverlay(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [sidebarOverlay])

  const consumePendingFiles = useCallback(() => setPendingUploadFiles([]), [])

  const searchTerm = searchQuery.trim().toLowerCase()
  const visibleFiles = useMemo(() => {
    let files = entries
    if (catParam) {
      if (catParam !== 'all') files = files.filter((entry) => categoryOf(entry.path) === catParam)
    } else if (dirParam) {
      const prefix = `${dirParam}/`
      files = files.filter((entry) => entry.path.startsWith(prefix))
    }
    if (searchTerm) files = files.filter((entry) => entry.path.toLowerCase().includes(searchTerm))
    return files
  }, [entries, catParam, dirParam, searchTerm])

  const sortedFiles = useMemo(() => {
    const order = sortDir === 'asc' ? 1 : -1
    const files = [...visibleFiles]
    files.sort((a, b) => {
      let diff = 0
      if (sortKey === 'name') diff = basename(a.path).localeCompare(basename(b.path), 'zh-CN')
      else if (sortKey === 'size') diff = a.size - b.size
      else if (sortKey === 'type')
        diff = fileTypeLabel(a.path).localeCompare(fileTypeLabel(b.path), 'zh-CN')
      if (diff === 0) diff = a.path.localeCompare(b.path)
      return diff * order
    })
    return files
  }, [visibleFiles, sortKey, sortDir])

  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | AssetCat, number> = {
      all: entries.length,
      model: 0,
      image: 0,
      audio: 0,
      text: 0,
      other: 0,
    }
    for (const entry of entries) counts[categoryOf(entry.path)] += 1
    return counts
  }, [entries])

  if (repoQuery.isLoading || orgQuery.isLoading) {
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <span className="ide-hint">正在加载仓库…</span>
          </div>
        </div>
      </main>
    )
  }

  if (repoQuery.isError || orgQuery.isError || !repoQuery.data || !orgQuery.data) {
    const notFound =
      (repoQuery.error instanceof ApiError && repoQuery.error.status === 404) ||
      (orgQuery.error instanceof ApiError && orgQuery.error.status === 404)
    const message = notFound
      ? '仓库不存在，或你没有访问权限'
      : ((repoQuery.error as Error | null)?.message ??
        (orgQuery.error as Error | null)?.message ??
        '加载失败')
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <p className="text-sm text-destructive">{message}</p>
            <p className="ide-hint" style={{ marginTop: 8 }}>
              <a href={`/o/${orgSlug}`} style={{ color: 'var(--ide-link)' }}>
                ← 返回仓库列表
              </a>
            </p>
          </div>
        </div>
      </main>
    )
  }

  const repo = repoQuery.data.repo
  const role = orgQuery.data.role
  const canWrite = can(role, 'repo.write')
  const canReview = can(role, 'submission.review')
  const canForceLock = can(role, 'lock.force')
  const pendingCount = submissions.filter((item) => item.status === 'in_review').length
  const selectedEntry = fileParam
    ? (entries.find((entry) => entry.path === fileParam) ?? null)
    : null
  const viewerEntry = viewerPath
    ? (entries.find((entry) => entry.path === viewerPath) ?? null)
    : null
  const revisionTime = revisions.find((item) => item.number === viewRev)?.createdAt ?? null
  const existingPaths = new Set((latestTreeQuery.data?.entries ?? []).map((entry) => entry.path))
  const selectedLock = selectedEntry
    ? (locks.find((lock) => lock.path === selectedEntry.path) ?? null)
    : null
  const historical = viewRev !== latest

  const updateParams = (patch: Record<string, string | number | null | undefined>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    setSearchParams(next)
  }

  const chooseTab = (tab: 'dir' | 'category') => {
    if (tab === 'category') updateParams({ cat: 'all', dir: null, file: null })
    else updateParams({ cat: null, file: null })
    setSearchQuery('')
  }

  const selectCategory = (cat: 'all' | AssetCat) => {
    updateParams({ cat, dir: null, file: null })
    setSearchQuery('')
  }

  const selectDir = (path: string) => {
    updateParams({ cat: null, dir: path || null, file: null })
    setSearchQuery('')
  }

  const selectFile = (path: string) => {
    updateParams({ file: path })
    setInspTab('preview')
  }

  const jumpToFile = (path: string) => {
    updateParams({ cat: null, dir: dirname(path) || null, file: path })
    setSearchQuery('')
    setInspTab('preview')
  }

  const switchRevision = (number: number, clearScope = false) => {
    updateParams({
      rev: number === latest ? null : number,
      commit: null,
      file: null,
      ...(clearScope ? { dir: null, cat: null } : {}),
    })
    setSearchQuery('')
  }

  const openReview = (id: string) => {
    updateParams({ submission: id })
  }

  const closeReview = () => {
    updateParams({ submission: null })
  }

  const openCommitDetail = (number: number) => {
    setCommitDetailRev(number)
    setCommitSelectedPath(null)
    setCommitDialogOpen(true)
  }

  const handleSort = (key: RepoSortKey) => {
    if (sortKey === key) setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const refreshAll = () => {
    void treeQuery.refetch()
    void latestTreeQuery.refetch()
    void commitsQuery.refetch()
    void diffQuery.refetch()
    void submissionsQuery.refetch()
    void locksQuery.refetch()
  }

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('已复制路径')
    } catch {
      toast.error('复制失败')
    }
  }

  const handleSubmitted = () => {
    void queryClient.invalidateQueries({ queryKey: ['submissions', orgSlug, repoSlug] })
    void queryClient.invalidateQueries({ queryKey: ['repo', orgSlug, repoSlug] })
    setDrawerTab('review')
    setDrawerOpen(true)
  }

  const onDragEnter = (event: DragEvent<HTMLElement>) => {
    if (event.dataTransfer.types.includes('Files')) {
      event.preventDefault()
      setDragging(true)
    }
  }
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (event.dataTransfer.types.includes('Files')) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }
  }
  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    const related = event.relatedTarget as Node | null
    if (!related || !event.currentTarget.contains(related)) setDragging(false)
  }
  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setDragging(false)
    const files = Array.from(event.dataTransfer.files)
    if (files.length === 0 || !canWrite) return
    if (historical) {
      toast.error('历史版本只读，请回到主线后再上传')
      return
    }
    setPendingUploadFiles(files)
    setUploadOpen(true)
  }

  const revisionNumbers = [
    ...new Set([...revisions.map((item) => item.number), ...(latest > 0 ? [latest] : [])]),
  ].sort((a, b) => b - a)

  const relativeTo = catParam ? '' : dirParam
  const scopeLabel = catParam
    ? `分类 · ${catParam === 'all' ? '全部素材' : CATEGORY_META[catParam].label}`
    : dirParam
      ? `/${dirParam}`
      : '全部素材'

  const sidebarBody = (
    <>
      <div className="ws-nav-tabs">
        <button
          type="button"
          className={cn('ws-nav-tab', !catParam && 'on')}
          onClick={() => chooseTab('dir')}
        >
          <FolderOpen size={13} /> 目录
        </button>
        <button
          type="button"
          className={cn('ws-nav-tab', !!catParam && 'on')}
          onClick={() => chooseTab('category')}
        >
          <LayoutGrid size={13} /> 分类
        </button>
      </div>
      {catParam ? (
        <div className="ws-cat-list">
          <button
            type="button"
            className={cn('win-nav-item', catParam === 'all' && 'sel')}
            onClick={() => selectCategory('all')}
          >
            <LayoutGrid size={14} className="win-ic" />
            <span className="win-nav-label">全部素材</span>
            <span className="win-nav-meta">{categoryCounts.all}</span>
          </button>
          {CATEGORY_KEYS.filter((key) => categoryCounts[key] > 0).map((key) => (
            <button
              key={key}
              type="button"
              className={cn('win-nav-item', catParam === key && 'sel')}
              onClick={() => selectCategory(key)}
            >
              <span
                className="ws-cat-dot"
                style={{ background: CATEGORY_META[key].color }}
                aria-hidden="true"
              />
              <span className="win-nav-label">{CATEGORY_META[key].label}</span>
              <span className="win-nav-meta">{categoryCounts[key]}</span>
            </button>
          ))}
          <div className="ws-nav-hint">分类视图跨目录汇总全部素材，适合整体盘点与检索。</div>
        </div>
      ) : (
        <>
          <WorkspaceTree
            entries={entries}
            selectedDir={dirParam}
            statusByPath={statusByPath}
            lockedPaths={lockedPaths}
            onSelectDir={(path) => {
              selectDir(path)
              setSidebarOverlay(false)
            }}
          />
          <div className="ws-nav-hint">目录即路径包：选中目录即可查看该路径下的全部素材。</div>
        </>
      )}
    </>
  )

  return (
    <main
      className="ide-center ws-root"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {dragging && (
        <div className="ide-drop-overlay">
          <Upload size={30} />
          <div>松开鼠标上传到「{repo.name}」</div>
          <div className="ide-hint">文件会加入新的提交</div>
        </div>
      )}

      <div className="ide-explorer">
        {sidebarOpen && !sidebarOverlay && (
          <ToolWindow
            side="left"
            title="资源管理器"
            actions={
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="收起侧边栏"
                onClick={() => setSidebarOpen(false)}
              >
                <PanelLeftClose size={14} />
              </Button>
            }
          >
            {sidebarBody}
          </ToolWindow>
        )}

        <div className="ide-explorer-main">
          <div className="ws-topbar">
            {!sidebarOpen && !sidebarOverlay && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="展开侧边栏"
                onClick={() => setSidebarOverlay(true)}
              >
                <PanelLeft size={15} />
              </Button>
            )}
            <div className="win-address ws-address">
              {catParam ? (
                <LayoutGrid size={13} className="win-address-ic" />
              ) : (
                <FolderOpen size={13} className="win-address-ic" />
              )}
              <div className="ide-crumbs win-crumbs">
                {catParam ? (
                  <>
                    <button
                      type="button"
                      className="win-crumb"
                      onClick={() => selectCategory('all')}
                    >
                      总览
                    </button>
                    {catParam !== 'all' && (
                      <>
                        <span className="csep">›</span>
                        <b className="ws-crumb-current">{CATEGORY_META[catParam].label}</b>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <button type="button" className="win-crumb" onClick={() => selectDir('')}>
                      {repo.name}
                    </button>
                    {dirParam
                      .split('/')
                      .filter(Boolean)
                      .map((segment, index, parts) => {
                        const partial = parts.slice(0, index + 1).join('/')
                        return (
                          <span key={partial} style={{ display: 'contents' }}>
                            <span className="csep">›</span>
                            <button
                              type="button"
                              className="win-crumb"
                              onClick={() => selectDir(partial)}
                            >
                              {segment}
                            </button>
                          </span>
                        )
                      })}
                  </>
                )}
              </div>
            </div>
            <span className="ide-grow" />
            {latest > 0 && (
              <Select
                value={String(viewRev)}
                onValueChange={(value) => switchRevision(Number(value))}
              >
                <SelectTrigger className="h-7 w-[88px] text-[11px]" aria-label="选择修订">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {revisionNumbers.map((number) => (
                    <SelectItem key={number} value={String(number)}>
                      r{number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={refreshAll}
              aria-label="刷新"
            >
              <RefreshCw size={14} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setLocksOpen(true)}
              aria-label="文件锁"
            >
              <Lock size={15} />
              {locks.length > 0 && <span className="win-lock-count">{locks.length}</span>}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setDetailsOpen((open) => !open)}
              aria-label={detailsOpen ? '隐藏详情面板' : '显示详情面板'}
              aria-pressed={detailsOpen}
            >
              <PanelRight size={15} />
            </Button>
            {canWrite && !historical && (
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <Upload size={14} /> 上传
              </Button>
            )}
          </div>

          {historical && (
            <div className="ws-history-bar">
              <span>正在查看历史版本 r{viewRev}（只读）</span>
              <button type="button" onClick={() => switchRevision(latest, true)}>
                回到主线 r{latest}
              </button>
            </div>
          )}

          <div className="ws-subbar">
            <span className="ws-count">
              {visibleFiles.length} 个素材 · {scopeLabel} · r{viewRev}
            </span>
            <span className="ide-grow" />
            <SearchField
              className="ws-search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索素材…"
              aria-label="搜索素材"
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" aria-label="排序">
                  <ArrowUpDown size={13} /> <span>排序</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuLabel>排序依据</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={sortKey}
                  onValueChange={(value) => setSortKey(value as RepoSortKey)}
                >
                  <DropdownMenuRadioItem value="name">名称</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="date">修改日期</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="type">类型</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="size">大小</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>排序方向</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={sortDir}
                  onValueChange={(value) => setSortDir(value as RepoSortDir)}
                >
                  <DropdownMenuRadioItem value="asc">升序</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="desc">降序</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="ws-view-toggle" role="group" aria-label="视图切换">
              {[
                { value: 'thumb' as const, label: '缩略图视图', icon: ImageIcon },
                { value: 'icon' as const, label: '图标视图', icon: LayoutGrid },
                { value: 'list' as const, label: '列表视图', icon: List },
              ].map((item) => {
                const IconComp = item.icon
                const active = viewMode === item.value
                return (
                  <Button
                    key={item.value}
                    type="button"
                    variant={active ? 'secondary' : 'ghost'}
                    size="icon-xs"
                    onClick={() => setViewMode(item.value)}
                    aria-label={item.label}
                    aria-pressed={active}
                    title={item.label}
                  >
                    <IconComp size={13} />
                  </Button>
                )
              })}
            </div>
          </div>

          <div className="ide-explorer-content">
            {latest === 0 ? (
              <div className="ide-diff-empty" style={{ gap: 8 }}>
                <Upload size={22} />
                <div>仓库还没有修订</div>
                <div className="ide-hint" style={{ maxWidth: 360 }}>
                  上传文件创建第一张审批单；评审通过并合并后会生成 r1。
                </div>
                {canWrite && (
                  <Button onClick={() => setUploadOpen(true)}>
                    <Upload size={14} /> 上传
                  </Button>
                )}
              </div>
            ) : visibleFiles.length === 0 ? (
              <div className="ide-diff-empty" style={{ gap: 8 }}>
                <div>{searchTerm ? '没有匹配的素材' : '这个路径 / 分类下暂无素材'}</div>
                <div className="ide-hint">
                  {searchTerm
                    ? '尝试修改搜索关键词。'
                    : '可以在左侧切换路径或分类，或者上传新的素材。'}
                </div>
              </div>
            ) : viewMode === 'thumb' ? (
              <div className="ide-file-grid-wrap">
                <RepoFileGrid
                  org={orgSlug}
                  repo={repoSlug}
                  folders={[]}
                  files={sortedFiles}
                  selectedPath={selectedEntry?.path ?? null}
                  statusByPath={statusByPath}
                  lockedPaths={lockedPaths}
                  relativeTo={relativeTo}
                  onOpenFolder={() => {}}
                  onSelectFile={selectFile}
                  onOpenFile={(path) => setViewerPath(path)}
                />
              </div>
            ) : viewMode === 'icon' ? (
              <div className="ws-icon-wrap">
                <RepoFileIcons
                  org={orgSlug}
                  repo={repoSlug}
                  files={sortedFiles}
                  selectedPath={selectedEntry?.path ?? null}
                  statusByPath={statusByPath}
                  lockedPaths={lockedPaths}
                  relativeTo={relativeTo}
                  onSelectFile={selectFile}
                  onOpenFile={(path) => setViewerPath(path)}
                />
              </div>
            ) : (
              <div className="win-table-wrap">
                <RepoFileTable
                  folders={[]}
                  files={sortedFiles}
                  selectedPath={selectedEntry?.path ?? null}
                  statusByPath={statusByPath}
                  lockedPaths={lockedPaths}
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={handleSort}
                  relativeTo={relativeTo}
                  revisionTime={revisionTime}
                  onOpenFolder={() => {}}
                  onSelectFile={selectFile}
                  onOpenFile={(path) => setViewerPath(path)}
                />
              </div>
            )}
          </div>
        </div>

        {detailsOpen && (
          <ToolWindow side="right" title="详情">
            <div className="ws-insp">
              <div className="ws-insp-tabs" role="tablist" aria-label="详情面板切换">
                {[
                  { value: 'preview' as const, label: '预览' },
                  { value: 'version' as const, label: '版本' },
                  { value: 'review' as const, label: '审批' },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={inspTab === item.value}
                    className={cn('ws-insp-tab', inspTab === item.value && 'on')}
                    onClick={() => setInspTab(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {inspTab === 'preview' &&
                (selectedEntry ? (
                  <div className="ide-props">
                    <div className="ide-details-preview">
                      <FilePreview org={orgSlug} repo={repoSlug} entry={selectedEntry} compact />
                    </div>
                    <PropertyList
                      items={[
                        { label: '名称', value: basename(selectedEntry.path) },
                        { label: '路径', value: selectedEntry.path },
                        { label: '类型', value: fileTypeLabel(selectedEntry.path) },
                        { label: '大小', value: formatBytes(selectedEntry.size) },
                        {
                          label: '修改日期',
                          value: revisionTime ? formatTime(revisionTime) : '—',
                        },
                        { label: '修订', value: `r${viewRev}` },
                        { label: 'SHA-256', value: `${selectedEntry.sha256.slice(0, 16)}…` },
                        {
                          label: '状态',
                          value:
                            statusByPath.get(selectedEntry.path) !== undefined
                              ? ACTION_META[statusByPath.get(selectedEntry.path)!].label
                              : '未修改',
                        },
                      ]}
                    />
                    <div className="ide-tw-btns">
                      <Button variant="outline" size="sm" className="w-full" asChild>
                        <a
                          href={objectUrl(orgSlug, repoSlug, selectedEntry.sha256)}
                          download={basename(selectedEntry.path)}
                        >
                          <Download size={12} /> 下载
                        </a>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => void copyText(selectedEntry.path)}
                      >
                        <Copy size={12} /> 复制路径
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="ide-tw-empty">选择素材查看预览与属性</div>
                ))}

              {inspTab === 'version' && (
                <div className="ide-props">
                  {selectedEntry ? (
                    <>
                      <div className="ws-insp-name">{basename(selectedEntry.path)}</div>
                      <div className="ws-insp-path">{selectedEntry.path}</div>
                      <PropertyList
                        items={[
                          { label: '当前修订', value: `r${viewRev}` },
                          {
                            label: '状态',
                            value:
                              statusByPath.get(selectedEntry.path) !== undefined
                                ? ACTION_META[statusByPath.get(selectedEntry.path)!].label
                                : '未修改',
                          },
                          { label: '大小', value: formatBytes(selectedEntry.size) },
                          {
                            label: '锁定',
                            value: selectedLock
                              ? `${authorNames.get(selectedLock.holderId) ?? selectedLock.holderId.slice(0, 8)} · 至 ${formatTime(selectedLock.expiresAt)}`
                              : '未锁定',
                          },
                        ]}
                      />
                      {selectedLock && (
                        <div className="ws-lock-box">
                          <Lock size={12} /> 该路径已被锁定，解锁后才能提交或合并。
                        </div>
                      )}
                      <div className="ws-sect-title">修订时间线</div>
                      <div className="ws-timeline">
                        {revisions.slice(0, 8).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className={cn('ws-timeline-item', item.number === viewRev && 'on')}
                            onClick={() => switchRevision(item.number)}
                          >
                            <span className="ws-timeline-dot" />
                            <span className="ws-tl-rev">r{item.number}</span>
                            <span className="ws-tl-msg">{item.message || '（无提交说明）'}</span>
                            <span className="ws-tl-meta">
                              {authorNames.get(item.authorId) ?? item.authorId.slice(0, 8)}
                            </span>
                          </button>
                        ))}
                      </div>
                      {historical && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={() => switchRevision(latest)}
                        >
                          回到主线 r{latest}
                        </Button>
                      )}
                    </>
                  ) : (
                    <div className="ide-tw-empty">选择素材查看版本与锁定信息</div>
                  )}
                </div>
              )}

              {inspTab === 'review' && (
                <div className="ide-props">
                  <div className="ws-sect-title">
                    审批单 <span className="ws-sect-count">{submissions.length}</span>
                  </div>
                  {submissions.length === 0 ? (
                    <div className="ide-tw-empty">还没有审批单</div>
                  ) : (
                    <div className="ws-insp-list">
                      {submissions.slice(0, 10).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="ws-insp-review"
                          onClick={() => openReview(item.id)}
                        >
                          <span className="ws-insp-review-main">
                            <span className="ws-insp-review-title">{item.title}</span>
                            <span className="ws-insp-review-meta">
                              {authorNames.get(item.authorId) ?? item.authorId.slice(0, 8)} · r
                              {item.baseRevision} · {formatTime(item.createdAt)}
                            </span>
                          </span>
                          <Badge variant="outline" className={STATUS_META[item.status].className}>
                            {STATUS_META[item.status].label}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </ToolWindow>
        )}
      </div>

      <div className={cn('ws-drawer', !drawerOpen && 'collapsed')}>
        <div className="ws-drawer-head">
          {[
            { value: 'changes' as const, label: '变更', count: diffEntries.length },
            { value: 'history' as const, label: '历史', count: revisions.length },
            { value: 'review' as const, label: '审批', count: submissions.length },
          ].map((item) => (
            <button
              key={item.value}
              type="button"
              className={cn('ws-drawer-tab', drawerTab === item.value && 'on')}
              onClick={() => {
                setDrawerTab(item.value)
                setDrawerOpen(true)
              }}
            >
              {item.label}
              <span className="ws-drawer-count">{item.count}</span>
            </button>
          ))}
          <span className="ide-grow" />
          <span className="ws-drawer-meta">
            {historical ? `历史版本 r${viewRev}（只读）` : `当前修订 r${viewRev} · 可提交`}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={drawerOpen ? '收起底部面板' : '展开底部面板'}
            onClick={() => setDrawerOpen((open) => !open)}
          >
            <span
              className="ws-drawer-chev"
              style={{ transform: drawerOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}
            >
              <ChevronDown size={13} />
            </span>
          </Button>
        </div>
        {drawerOpen && (
          <div className="ws-drawer-body">
            {drawerTab === 'changes' &&
              (diffEntries.length === 0 ? (
                <div className="ws-drawer-empty">当前修订没有文件变更</div>
              ) : (
                <div className="ws-change-list">
                  {diffEntries.map((entry) => (
                    <button
                      key={entry.path}
                      type="button"
                      className="ws-change-row"
                      disabled={entry.action === 'delete'}
                      onClick={() => jumpToFile(entry.path)}
                    >
                      <Badge variant="outline" className={ACTION_META[entry.action].className}>
                        {ACTION_META[entry.action].letter}
                      </Badge>
                      <span className="ws-change-name">{basename(entry.path)}</span>
                      <span className="ws-change-path">{entry.path}</span>
                      <span className="ide-grow" />
                      <span className="ws-change-size">
                        {entry.after
                          ? formatBytes(entry.after.size)
                          : entry.before
                            ? formatBytes(entry.before.size)
                            : '—'}
                      </span>
                    </button>
                  ))}
                </div>
              ))}

            {drawerTab === 'history' &&
              (revisions.length === 0 ? (
                <div className="ws-drawer-empty">还没有修订</div>
              ) : (
                <div className="ws-history-list">
                  {revisions.map((item) => (
                    <div
                      key={item.id}
                      className={cn('ws-history-row', item.number === viewRev && 'on')}
                    >
                      <button
                        type="button"
                        className="ws-history-main"
                        onClick={() => switchRevision(item.number, true)}
                      >
                        <span className="ws-timeline-dot" />
                        <span className="ws-tl-rev">r{item.number}</span>
                        <span className="ws-tl-msg">{item.message || '（无提交说明）'}</span>
                        <span className="ws-tl-meta">
                          {authorNames.get(item.authorId) ?? item.authorId.slice(0, 8)} ·{' '}
                          {formatTime(item.createdAt)}
                        </span>
                        {item.number === latest && <span className="ws-tag">当前</span>}
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => openCommitDetail(item.number)}
                      >
                        详情
                      </Button>
                    </div>
                  ))}
                </div>
              ))}

            {drawerTab === 'review' &&
              (submissions.length === 0 ? (
                <div className="ws-drawer-empty">还没有审批单</div>
              ) : (
                <div className="ws-review-list">
                  {submissions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="ws-review-row"
                      onClick={() => openReview(item.id)}
                    >
                      <Badge variant="outline" className={STATUS_META[item.status].className}>
                        {STATUS_META[item.status].label}
                      </Badge>
                      <span className="ws-review-title">{item.title}</span>
                      <span className="ws-review-meta">
                        {authorNames.get(item.authorId) ?? item.authorId.slice(0, 8)} · 基线 r
                        {item.baseRevision} · {formatTime(item.createdAt)}
                      </span>
                      <span className="ide-grow" />
                      <span className="ws-review-open">查看审批单</span>
                    </button>
                  ))}
                </div>
              ))}
          </div>
        )}
      </div>

      <StatusBar
        left={
          <>
            <StatusBarItem>
              {visibleFiles.length} 个素材 · {scopeLabel}
            </StatusBarItem>
            {selectedEntry && (
              <StatusBarItem className="ide-optional">已选择 {selectedEntry.path}</StatusBarItem>
            )}
          </>
        }
        right={
          <>
            {pendingCount > 0 && <StatusBarItem>待审批 {pendingCount}</StatusBarItem>}
            {locks.length > 0 && <StatusBarItem>锁定 {locks.length}</StatusBarItem>}
            <StatusBarItem>
              <GitBranch size={12} /> main @ r{latest}
            </StatusBarItem>
          </>
        }
      />

      {sidebarOverlay && (
        <div className="ide-sidebar-layer">
          <div className="ide-sidebar-backdrop" onClick={() => setSidebarOverlay(false)} />
          <aside className="ide-sidebar-float" role="dialog" aria-modal="true" aria-label="侧边栏">
            <div className="ide-sidebar-float-head">
              <span className="ide-brand">
                <span className="ide-logo">A</span>
                <span className="ide-brand-text">AllinAssets</span>
              </span>
              <span className="ide-grow" />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="固定侧边栏"
                onClick={() => {
                  setSidebarOpen(true)
                  setSidebarOverlay(false)
                }}
              >
                <Pin size={14} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="收起侧边栏"
                onClick={() => setSidebarOverlay(false)}
              >
                <X size={15} />
              </Button>
            </div>
            <div className="ide-tw-head">
              <span className="ide-tw-title">资源管理器</span>
            </div>
            <ScrollArea className="ide-tw-scroll">
              <div className="ide-tw-body">{sidebarBody}</div>
            </ScrollArea>
          </aside>
        </div>
      )}

      <Dialog
        open={!!viewerEntry}
        onOpenChange={(next) => {
          if (!next) setViewerPath(null)
        }}
      >
        {viewerEntry && (
          <DialogContent className="ide-viewer-dialog" showCloseButton={false}>
            <DialogTitle className="sr-only">{viewerEntry.path}</DialogTitle>
            <DialogDescription className="sr-only">文件预览与详细信息</DialogDescription>
            <div className="ide-viewer-head">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setViewerPath(null)}
                aria-label="返回"
              >
                <ArrowLeft size={16} />
              </Button>
              <span className="ide-viewer-name">{basename(viewerEntry.path)}</span>
              <Button variant="ghost" size="icon-sm" asChild>
                <a
                  href={objectUrl(orgSlug, repoSlug, viewerEntry.sha256)}
                  download={basename(viewerEntry.path)}
                  aria-label="下载"
                >
                  <Download size={16} />
                </a>
              </Button>
            </div>
            <div className="ide-viewer-body">
              <FilePreview org={orgSlug} repo={repoSlug} entry={viewerEntry} />
            </div>
            <div className="ide-viewer-meta">
              <PropertyList
                items={[
                  { label: '路径', value: viewerEntry.path },
                  { label: '类型', value: fileTypeLabel(viewerEntry.path) },
                  { label: '大小', value: formatBytes(viewerEntry.size) },
                  { label: '修订', value: `r${viewRev}` },
                  { label: 'SHA-256', value: `${viewerEntry.sha256.slice(0, 16)}…` },
                ]}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => void copyText(viewerEntry.path)}
              >
                <Copy size={13} /> 复制路径
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      <LocksDialog
        open={locksOpen}
        onOpenChange={setLocksOpen}
        org={orgSlug}
        repo={repoSlug}
        selectedPath={selectedEntry?.path ?? null}
        canWrite={canWrite && !historical}
        canForce={canForceLock}
        currentUserId={meQuery.data?.user.id}
        memberNames={authorNames}
      />

      {canWrite && !historical && (
        <NewSubmissionDialog
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          org={orgSlug}
          repo={repoSlug}
          latestRevision={latest}
          existingPaths={existingPaths}
          initialFiles={pendingUploadFiles}
          onInitialFilesUsed={consumePendingFiles}
          onCreated={handleSubmitted}
        />
      )}

      <Dialog
        open={!!reviewParam}
        onOpenChange={(next) => {
          if (!next) closeReview()
        }}
      >
        {reviewParam && (
          <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle className="sr-only">审批单详情</DialogTitle>
              <DialogDescription className="sr-only">查看并处理审批单</DialogDescription>
            </DialogHeader>
            {reviewDetailQuery.isLoading ? (
              <div className="ide-diff-empty">正在加载审批单…</div>
            ) : reviewDetailQuery.isError ? (
              <div className="ide-diff-empty">
                加载失败：{(reviewDetailQuery.error as Error).message}
              </div>
            ) : reviewDetailQuery.data ? (
              <RepoReviewView
                key={reviewDetailQuery.data.submission.id}
                org={orgSlug}
                repo={repoSlug}
                detail={reviewDetailQuery.data}
                canReview={canReview}
                memberNames={authorNames}
              />
            ) : (
              <div className="ide-diff-empty">审批单不存在</div>
            )}
          </DialogContent>
        )}
      </Dialog>

      <Dialog
        open={commitDialogOpen}
        onOpenChange={(next) => {
          if (!next) {
            setCommitDialogOpen(false)
            setCommitDetailRev(null)
          }
        }}
      >
        {commitDialogOpen && commitDetail && (
          <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-5xl">
            <DialogHeader>
              <DialogTitle className="sr-only">提交详情 r{commitDetail.number}</DialogTitle>
              <DialogDescription className="sr-only">查看提交信息与文件新旧对比</DialogDescription>
            </DialogHeader>
            {commitDiffQuery.isLoading ? (
              <div className="ide-diff-empty">正在加载提交详情…</div>
            ) : commitDiffQuery.isError ? (
              <div className="ide-diff-empty">
                加载失败：{(commitDiffQuery.error as Error).message}
              </div>
            ) : (
              <RepoCommitView
                org={orgSlug}
                repo={repoSlug}
                commit={commitDetail}
                authorName={
                  authorNames.get(commitDetail.authorId) ?? commitDetail.authorId.slice(0, 8)
                }
                entries={commitDiffEntries}
                selected={commitSelectedEntry}
                onSelect={(entry) => setCommitSelectedPath(entry.path)}
                onViewFiles={() => {
                  setCommitDialogOpen(false)
                  setCommitDetailRev(null)
                  switchRevision(commitDetail.number, true)
                }}
              />
            )}
          </DialogContent>
        )}
      </Dialog>
    </main>
  )
}
