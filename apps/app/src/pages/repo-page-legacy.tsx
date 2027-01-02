import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Copy,
  Download,
  FolderOpen,
  GitBranch,
  History,
  Inbox,
  LayoutGrid,
  LayoutList,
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
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, ApiError, objectUrl, type DiffEntry, type TreeEntry } from '@allin-assets/api-client'
import {
  Badge,
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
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
  Tabs,
  TabsList,
  TabsTrigger,
  ToolWindow,
} from '@allin-assets/ui'
import { ACTION_META, fileTypeLabel, formatBytes, formatTime, STATUS_META } from '@/lib/format'
import { can } from '@/lib/permissions'
import { useIsMobile } from '@/lib/use-media-query'
import { NewSubmissionDialog } from '@/components/new-submission-dialog'
import { FilePreview } from '@/components/repo/file-preview'
import { LocksDialog } from '@/components/repo/locks-dialog'
import { RepoCommitView } from '@/components/repo/repo-commit-view'
import { RepoFileTree } from '@/components/repo/repo-file-tree'
import {
  RepoFileGrid,
  RepoFileTable,
  type RepoFolderEntry,
  type RepoSortDir,
  type RepoSortKey,
} from '@/components/repo/repo-files-view'
import { RepoGitLog } from '@/components/repo/repo-git-log'
import { RepoReviewQueue } from '@/components/repo/repo-review-queue'
import { RepoReviewView } from '@/components/repo/repo-review-view'

type View = 'files' | 'review' | 'git'

const EMPTY_ENTRIES: TreeEntry[] = []
const EMPTY_DIFF: DiffEntry[] = []

function dirname(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

function basename(path: string): string {
  return path.split('/').pop() ?? path
}

/** 按当前目录拆分出直接子文件夹与文件（资源管理器视图） */
function buildListing(
  entries: TreeEntry[],
  dir: string,
): { folders: RepoFolderEntry[]; files: TreeEntry[] } {
  const prefix = dir ? `${dir}/` : ''
  const folderMap = new Map<string, string>()
  const files: TreeEntry[] = []
  for (const entry of entries) {
    if (!entry.path.startsWith(prefix)) continue
    const rest = entry.path.slice(prefix.length)
    if (!rest) continue
    const slash = rest.indexOf('/')
    if (slash === -1) {
      files.push(entry)
    } else {
      const name = rest.slice(0, slash)
      folderMap.set(`${prefix}${name}`, name)
    }
  }
  return {
    folders: [...folderMap.entries()]
      .map(([path, name]) => ({ path, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
  }
}

/** 仓库工作台：资源管理器式布局（导航窗格 / 文件列表 / 详细信息 + 提交与审批 + 版本控制） */
export function RepoPage() {
  const { org: orgSlug = '', repo: repoSlug = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const isMobile = useIsMobile()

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

  // URL 上的视图状态（Search Everywhere 与刷新都会用到）
  const viewParam = searchParams.get('view')
  const view: View = viewParam === 'review' || viewParam === 'git' ? viewParam : 'files'
  const dirParam = searchParams.get('dir') ?? ''
  const fileParam = searchParams.get('file')
  const revParamRaw = searchParams.get('rev')
  const revParam = revParamRaw ? Number(revParamRaw) : undefined
  const commitParamRaw = searchParams.get('commit')
  const commitParam = commitParamRaw ? Number(commitParamRaw) : undefined
  const submissionParam = searchParams.get('submission')
  const dir = dirParam || (fileParam ? dirname(fileParam) : '')

  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const viewRev = revParam && revParam > 0 && revParam <= latest ? revParam : latest
  const validCommitParam =
    commitParam && commitParam >= 1 && commitParam <= latest ? commitParam : null
  // 桌面端默认查看最新提交；移动端先进入提交列表，点开才显示详情
  const selectedCommit = isMobile ? validCommitParam : (validCommitParam ?? latest)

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
  const commitDetailQuery = useQuery({
    queryKey: ['commit', orgSlug, repoSlug, selectedCommit],
    queryFn: () => api.commit(orgSlug, repoSlug, selectedCommit ?? 1),
    enabled: view === 'git' && !!selectedCommit && !!orgSlug && !!repoSlug,
  })

  const revisions = commitsQuery.data?.items ?? []
  const commit = selectedCommit
    ? (commitDetailQuery.data?.revision ??
      revisions.find((item) => item.number === selectedCommit) ??
      revisions[0] ??
      null)
    : null

  const submissions = submissionsQuery.data?.items ?? []
  const validSubmissionParam =
    submissionParam && submissions.some((item) => item.id === submissionParam)
      ? submissionParam
      : null
  const selectedSubmissionId = isMobile
    ? validSubmissionParam
    : (validSubmissionParam ?? submissions[0]?.id ?? null)
  const submissionDetailQuery = useQuery({
    queryKey: ['submission', orgSlug, repoSlug, selectedSubmissionId],
    queryFn: () => api.submission(orgSlug, repoSlug, selectedSubmissionId ?? ''),
    enabled: view === 'review' && !!selectedSubmissionId,
  })

  const diffTo = view === 'git' ? (selectedCommit ?? 0) : viewRev
  const diffFrom = Math.max(diffTo - 1, 0)
  const diffQuery = useQuery({
    queryKey: ['diff', orgSlug, repoSlug, diffFrom, diffTo],
    queryFn: () => api.diff(orgSlug, repoSlug, diffFrom, diffTo),
    enabled: view !== 'review' && !!orgSlug && !!repoSlug && diffTo > 0,
  })
  const diffEntries = diffQuery.data?.entries ?? EMPTY_DIFF

  const statusByPath = useMemo(
    () => new Map(diffEntries.map((entry) => [entry.path, entry.action])),
    [diffEntries],
  )

  const entries = treeQuery.data?.entries ?? EMPTY_ENTRIES
  const listing = useMemo(() => buildListing(entries, dir), [entries, dir])

  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarOverlay, setSidebarOverlay] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [viewerPath, setViewerPath] = useState<string | null>(null)
  const [diffPath, setDiffPath] = useState<string | null>(null)
  const [locksOpen, setLocksOpen] = useState(false)
  const [viewMode, setViewMode] = useState<'details' | 'large'>('details')
  const [sortKey, setSortKey] = useState<RepoSortKey>('name')
  const [sortDir, setSortDir] = useState<RepoSortDir>('asc')
  const [searchQuery, setSearchQuery] = useState('')
  const navKey = `${orgSlug}/${repoSlug}`
  const [navState, setNavState] = useState<{ key: string; stack: string[]; pos: number }>({
    key: navKey,
    stack: [dir],
    pos: 0,
  })
  const nav = navState.key === navKey ? navState : { key: navKey, stack: [dir], pos: 0 }

  // 搜索：在当前目录子树内递归过滤（Windows 资源管理器搜索的简化）
  const searchTerm = searchQuery.trim().toLowerCase()
  const searchListing = useMemo(() => {
    if (!searchTerm) return listing
    const prefix = dir ? `${dir}/` : ''
    const matchedFolderMap = new Map<string, string>()
    const matchedFiles: TreeEntry[] = []
    for (const entry of entries) {
      if (!entry.path.startsWith(prefix)) continue
      const relative = entry.path.slice(prefix.length)
      if (!relative.toLowerCase().includes(searchTerm)) continue
      matchedFiles.push(entry)
      const parts = relative.split('/')
      for (let index = 1; index < parts.length; index++) {
        const folderPath = `${prefix}${parts.slice(0, index).join('/')}`
        matchedFolderMap.set(folderPath, parts[index - 1] ?? folderPath)
      }
    }
    return {
      folders: [...matchedFolderMap.entries()]
        .map(([path, name]) => ({ path, name }))
        .sort((a, b) => a.path.localeCompare(b.path)),
      files: matchedFiles.sort((a, b) => a.path.localeCompare(b.path)),
    }
  }, [entries, dir, listing, searchTerm])

  const sortedFolders = useMemo(() => {
    const folders = [...searchListing.folders]
    folders.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    if (sortKey === 'name' && sortDir === 'desc') folders.reverse()
    return folders
  }, [searchListing, sortKey, sortDir])

  const sortedFiles = useMemo(() => {
    const order = sortDir === 'asc' ? 1 : -1
    const files = [...searchListing.files]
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
  }, [searchListing, sortKey, sortDir])

  const revisionTime = revisions.find((item) => item.number === viewRev)?.createdAt ?? null
  const effectiveViewMode = isMobile ? 'large' : viewMode

  // 切换提交 / 视图时重置在对比中选中的文件
  useEffect(() => {
    setDiffPath(null)
  }, [selectedCommit, view])
  // 关闭移动端查看器
  useEffect(() => {
    if (!isMobile) setViewerPath(null)
  }, [isMobile])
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
              <Link to={`/${orgSlug}`} style={{ color: 'var(--ide-link)' }}>
                ← 返回仓库列表
              </Link>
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
  const authorNames = new Map(
    (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
  )
  const pendingCount = submissions.filter((item) => item.status === 'in_review').length
  const lockCount = locksQuery.data?.items.length ?? 0

  const selectedEntry = fileParam
    ? (entries.find((entry) => entry.path === fileParam) ?? null)
    : null
  const selectedStatus = selectedEntry ? statusByPath.get(selectedEntry.path) : undefined
  const viewerEntry = viewerPath
    ? (entries.find((entry) => entry.path === viewerPath) ?? null)
    : null
  const selectedChange =
    diffEntries.find((entry) => entry.path === diffPath) ?? diffEntries[0] ?? null
  const selectedSubmission = submissions.find((item) => item.id === selectedSubmissionId) ?? null
  const detail = submissionDetailQuery.data ?? null
  const existingPaths = new Set((latestTreeQuery.data?.entries ?? []).map((entry) => entry.path))

  const updateParams = (patch: Record<string, string | number | null | undefined>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    setSearchParams(next)
  }

  const pushDirHistory = (nextDir: string) => {
    setNavState((state) => {
      const current = state.key === navKey ? state : { key: navKey, stack: [dir], pos: 0 }
      let stack = current.stack
      let pos = current.pos
      if (stack[pos] !== dir) {
        stack = [...stack.slice(0, pos + 1), dir]
        pos = stack.length - 1
      }
      if (stack[pos] === nextDir) return { key: navKey, stack, pos }
      stack = [...stack.slice(0, pos + 1), nextDir]
      return { key: navKey, stack, pos: stack.length - 1 }
    })
  }

  const openView = (next: View) => {
    updateParams({ view: next === 'files' ? null : next })
    setSearchQuery('')
  }

  const openFolder = (path: string) => {
    pushDirHistory(path)
    updateParams({ view: null, dir: path || null, file: null })
    setSearchQuery('')
  }

  const openFile = (path: string) => {
    pushDirHistory(dirname(path))
    updateParams({ view: null, dir: dirname(path) || null, file: path })
    if (isMobile) setViewerPath(path)
  }

  const openCommit = (number: number) => {
    updateParams({ view: 'git', commit: isMobile ? number : number === latest ? null : number })
  }

  const openSubmission = (id: string) => {
    updateParams({ view: 'review', submission: id })
  }

  const goUp = () => {
    if (!dir) return
    const parent = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : ''
    openFolder(parent)
  }

  const goBack = () => {
    if (nav.pos <= 0) return
    const pos = nav.pos - 1
    setNavState({ key: navKey, stack: nav.stack, pos })
    updateParams({ view: null, dir: nav.stack[pos] || null, file: null })
    setSearchQuery('')
  }

  const goForward = () => {
    if (nav.pos >= nav.stack.length - 1) return
    const pos = nav.pos + 1
    setNavState({ key: navKey, stack: nav.stack, pos })
    updateParams({ view: null, dir: nav.stack[pos] || null, file: null })
    setSearchQuery('')
  }

  const handleSort = (key: RepoSortKey) => {
    if (sortKey === key) setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const refreshFiles = () => {
    void treeQuery.refetch()
    void latestTreeQuery.refetch()
    void commitsQuery.refetch()
    void diffQuery.refetch()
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
    updateParams({ view: 'review' })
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
    setPendingUploadFiles(files)
    setUploadOpen(true)
  }

  const revisionNumbers = [
    ...new Set([...revisions.map((item) => item.number), ...(latest > 0 ? [latest] : [])]),
  ].sort((a, b) => b - a)

  const panelSubmission = detail?.submission ?? selectedSubmission
  const reviewSteps = (() => {
    const status = detail?.submission.status ?? selectedSubmission?.status
    return {
      review:
        status === 'in_review'
          ? 'active'
          : status === 'approved' || status === 'merged'
            ? 'done'
            : status === 'rejected'
              ? 'bad'
              : '',
      merge: status === 'merged' ? 'done' : status === 'approved' ? 'active' : '',
    }
  })()

  const sidebarTitle = view === 'files' ? '导航' : view === 'review' ? '提交与审批' : '版本控制'
  const sidebarBody = (
    <>
      {view === 'files' && (
        <RepoFileTree
          entries={entries}
          revision={viewRev}
          selectedPath={selectedEntry?.path ?? null}
          selectedDir={dir}
          statusByPath={statusByPath}
          changedEntries={diffEntries}
          rootName={repo.name}
          onSelectFile={(path) => {
            openFile(path)
            setSidebarOverlay(false)
          }}
          onSelectDir={(path) => {
            openFolder(path)
            setSidebarOverlay(false)
          }}
        />
      )}
      {view === 'review' && (
        <RepoReviewQueue
          submissions={submissions}
          selectedId={selectedSubmissionId}
          authorNames={authorNames}
          onSelect={(id) => {
            openSubmission(id)
            setSidebarOverlay(false)
          }}
        />
      )}
      {view === 'git' && (
        <RepoGitLog
          revisions={revisions}
          latestRevision={latest}
          selectedCommit={selectedCommit}
          authorNames={authorNames}
          onSelect={(number) => {
            openCommit(number)
            setSidebarOverlay(false)
          }}
        />
      )}
    </>
  )

  const statusLeft =
    view === 'files' ? (
      <>
        <StatusBarItem>
          {sortedFolders.length + sortedFiles.length} 个项目
          {searchTerm ? `（搜索：${searchQuery.trim()}）` : ''}
        </StatusBarItem>
        {selectedEntry && (
          <StatusBarItem className="ide-optional">已选择 {selectedEntry.path}</StatusBarItem>
        )}
      </>
    ) : view === 'review' ? (
      <StatusBarItem>
        共 {submissions.length} 张审批单{pendingCount > 0 ? ` · ${pendingCount} 张待审批` : ''}
      </StatusBarItem>
    ) : (
      <StatusBarItem>共 {revisions.length} 个修订</StatusBarItem>
    )

  return (
    <main
      className="ide-center"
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
        {!isMobile && sidebarOpen && !sidebarOverlay && (
          <ToolWindow
            side="left"
            title={sidebarTitle}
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
          <div className="ide-commandbar">
            {!sidebarOverlay && (isMobile || !sidebarOpen) && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setSidebarOverlay(true)}
                aria-label="展开侧边栏"
              >
                <PanelLeft size={15} />
              </Button>
            )}
            <Tabs value={view} onValueChange={(value) => openView(value as View)} className="gap-0">
              <TabsList className="ide-view-tabs">
                <TabsTrigger value="files">
                  <FolderOpen size={14} /> 文件
                </TabsTrigger>
                <TabsTrigger value="review">
                  <Inbox size={14} /> 提交与审批
                  {pendingCount > 0 && (
                    <Badge variant="outline" className="ide-chip pending">
                      {pendingCount}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="git">
                  <History size={14} /> 版本控制
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <span className="ide-grow" />
            {view === 'files' && latest > 0 && (
              <Select
                value={String(viewRev)}
                onValueChange={(value) => {
                  updateParams({
                    rev: Number(value) === latest ? null : Number(value),
                    dir: null,
                    file: null,
                  })
                  setSearchQuery('')
                }}
              >
                <SelectTrigger className="h-7 w-[92px] text-[11px]" aria-label="选择修订">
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
            {view === 'files' && (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="ide-hide-mobile"
                      aria-label="排序"
                    >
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
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="ide-hide-mobile"
                      aria-label="视图"
                    >
                      <LayoutList size={13} /> <span>查看</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-36">
                    <DropdownMenuRadioGroup
                      value={viewMode}
                      onValueChange={(value) => setViewMode(value as 'details' | 'large')}
                    >
                      <DropdownMenuRadioItem value="details">
                        <LayoutList size={13} /> 详细信息
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="large">
                        <LayoutGrid size={13} /> 大图标
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
            {view === 'review' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void submissionsQuery.refetch()}
                aria-label="刷新审批单"
              >
                <RefreshCw size={14} /> <span className="ide-hide-mobile">刷新</span>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setLocksOpen(true)}
              aria-label="文件锁"
            >
              <Lock size={15} />
              {lockCount > 0 && <span className="win-lock-count">{lockCount}</span>}
            </Button>
            {!isMobile && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setDetailsOpen((open) => !open)}
                aria-label={detailsOpen ? '隐藏详细信息' : '显示详细信息'}
                aria-pressed={detailsOpen}
              >
                <PanelRight size={15} />
              </Button>
            )}
            {canWrite && (
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <Upload size={14} /> 上传
              </Button>
            )}
          </div>

          {view === 'files' && (
            <div className="win-toolbar">
              <div className="win-nav-btns">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={goBack}
                  disabled={nav.pos <= 0}
                  aria-label="后退"
                >
                  <ArrowLeft size={14} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={goForward}
                  disabled={nav.pos >= nav.stack.length - 1}
                  aria-label="前进"
                >
                  <ArrowRight size={14} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={goUp}
                  disabled={!dir}
                  aria-label="上一级"
                >
                  <ArrowUp size={14} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={refreshFiles}
                  aria-label="刷新文件"
                >
                  <RefreshCw size={13} />
                </Button>
              </div>
              <div className="win-address">
                <FolderOpen size={13} className="win-address-ic" />
                <div className="ide-crumbs win-crumbs">
                  <button type="button" className="win-crumb" onClick={() => openFolder('')}>
                    {repo.name}
                  </button>
                  {dir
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
                            onClick={() => openFolder(partial)}
                          >
                            {segment}
                          </button>
                        </span>
                      )
                    })}
                </div>
              </div>
              <SearchField
                className="win-search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={`搜索 ${repo.name}`}
                aria-label="搜索文件"
              />
            </div>
          )}

          {view === 'review' && isMobile && selectedSubmissionId && (
            <div className="ide-addressbar">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => updateParams({ submission: null })}
              >
                <ArrowLeft size={14} /> 审批单列表
              </Button>
            </div>
          )}

          {view === 'git' && isMobile && selectedCommit && (
            <div className="ide-addressbar">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => updateParams({ commit: null })}
              >
                <ArrowLeft size={14} /> 提交列表
              </Button>
            </div>
          )}

          <div className="ide-explorer-content">
            {view === 'files' &&
              (latest === 0 ? (
                <div className="ide-diff-empty" style={{ gap: 8 }}>
                  <Upload size={22} />
                  <div>仓库还没有修订</div>
                  <div className="ide-hint" style={{ maxWidth: 360 }}>
                    把文件拖到这里，或点击「上传」创建第一张审批单；评审通过并合并后会生成 r1。
                  </div>
                  {canWrite && (
                    <Button onClick={() => setUploadOpen(true)}>
                      <Upload size={14} /> 上传
                    </Button>
                  )}
                </div>
              ) : effectiveViewMode === 'details' ? (
                <div className="win-table-wrap">
                  <RepoFileTable
                    folders={sortedFolders}
                    files={sortedFiles}
                    selectedPath={selectedEntry?.path ?? null}
                    statusByPath={statusByPath}
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                    relativeTo={searchTerm ? dir : undefined}
                    revisionTime={revisionTime}
                    onOpenFolder={openFolder}
                    onSelectFile={openFile}
                    onOpenFile={(path) => setViewerPath(path)}
                  />
                </div>
              ) : (
                <div className="ide-file-grid-wrap">
                  <RepoFileGrid
                    org={orgSlug}
                    repo={repoSlug}
                    folders={sortedFolders}
                    files={sortedFiles}
                    selectedPath={selectedEntry?.path ?? null}
                    statusByPath={statusByPath}
                    relativeTo={searchTerm ? dir : undefined}
                    onOpenFolder={openFolder}
                    onSelectFile={openFile}
                    onOpenFile={(path) => setViewerPath(path)}
                  />
                </div>
              ))}

            {view === 'review' &&
              (isMobile && !selectedSubmissionId ? (
                <div className="ide-scroll ide-mobile-panel">
                  <RepoReviewQueue
                    submissions={submissions}
                    selectedId={null}
                    authorNames={authorNames}
                    onSelect={openSubmission}
                  />
                </div>
              ) : submissionDetailQuery.isLoading ? (
                <div className="ide-diff-empty">正在加载审批单…</div>
              ) : submissionDetailQuery.isError ? (
                <div className="ide-diff-empty">
                  加载失败：{(submissionDetailQuery.error as Error).message}
                </div>
              ) : detail ? (
                <div className="ide-scroll">
                  <RepoReviewView
                    key={detail.submission.id}
                    org={orgSlug}
                    repo={repoSlug}
                    detail={detail}
                    canReview={canReview}
                    memberNames={authorNames}
                  />
                </div>
              ) : (
                <div className="ide-diff-empty">选择审批单查看详情</div>
              ))}

            {view === 'git' &&
              (isMobile && !selectedCommit ? (
                <div className="ide-scroll ide-mobile-panel">
                  <RepoGitLog
                    revisions={revisions}
                    latestRevision={latest}
                    selectedCommit={null}
                    authorNames={authorNames}
                    onSelect={openCommit}
                  />
                </div>
              ) : commit ? (
                <RepoCommitView
                  org={orgSlug}
                  repo={repoSlug}
                  commit={commit}
                  authorName={authorNames.get(commit.authorId) ?? commit.authorId.slice(0, 8)}
                  entries={diffEntries}
                  selected={selectedChange}
                  onSelect={(entry) => setDiffPath(entry.path)}
                  onViewFiles={() =>
                    updateParams({
                      view: null,
                      rev: commit.number === latest ? null : commit.number,
                      dir: null,
                      file: null,
                    })
                  }
                />
              ) : (
                <div className="ide-diff-empty">
                  {commitsQuery.isLoading ? '正在加载提交…' : '还没有修订'}
                </div>
              ))}
          </div>
        </div>

        {!isMobile && detailsOpen && (
          <ToolWindow
            side="right"
            title={view === 'files' ? '详细信息' : view === 'review' ? '审批信息' : '提交信息'}
          >
            {view === 'files' &&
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
                        value: selectedStatus ? ACTION_META[selectedStatus].label : '未修改',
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
                <div className="ide-tw-empty">选择文件查看详细信息</div>
              ))}

            {view === 'review' && panelSubmission && (
              <div className="ide-props">
                <PropertyList
                  items={[
                    {
                      label: '状态',
                      value: (
                        <Badge
                          variant="outline"
                          className={STATUS_META[panelSubmission.status].className}
                        >
                          {STATUS_META[panelSubmission.status].label}
                        </Badge>
                      ),
                    },
                    {
                      label: '提交人',
                      value:
                        authorNames.get(panelSubmission.authorId) ??
                        panelSubmission.authorId.slice(0, 8),
                    },
                    { label: '基线', value: `r${panelSubmission.baseRevision}` },
                    { label: '变更', value: `${detail?.changes.length ?? '…'} 个文件` },
                    { label: '创建时间', value: formatTime(panelSubmission.createdAt) },
                    { label: '评审', value: detail?.reviews.length ?? 0 },
                  ]}
                />
                <div className="ide-steps">
                  <div className="ide-step done">提交</div>
                  <div className={cn('ide-step', reviewSteps.review)}>评审</div>
                  <div className={cn('ide-step', reviewSteps.merge)}>合并</div>
                </div>
                <div className="ide-hint" style={{ marginTop: 10 }}>
                  状态机：待审批 → 已通过 → 已合并（评审通过后由评审员或管理员合并到主线）。
                </div>
              </div>
            )}

            {view === 'git' && commit && (
              <div className="ide-props">
                <PropertyList
                  items={[
                    { label: '修订', value: `r${commit.number}` },
                    { label: '标题', value: commit.message },
                    {
                      label: '提交人',
                      value: authorNames.get(commit.authorId) ?? commit.authorId.slice(0, 8),
                    },
                    { label: '时间', value: formatTime(commit.createdAt) },
                    { label: '变更', value: `${diffEntries.length} 个文件` },
                    { label: 'ID', value: `${commit.id.slice(0, 16)}…` },
                  ]}
                />
              </div>
            )}
          </ToolWindow>
        )}
      </div>

      {sidebarOverlay && (
        <div className="ide-sidebar-layer">
          <div className="ide-sidebar-backdrop" onClick={() => setSidebarOverlay(false)} />
          <aside className="ide-sidebar-float" role="dialog" aria-modal="true" aria-label="侧边栏">
            <div className="ide-sidebar-float-head">
              <span className="ide-brand">
                <img className="ide-logo" src="/allin-assets.png" alt="" />
                <span className="ide-brand-text">AllinAssets</span>
              </span>
              <span className="ide-grow" />
              {!isMobile && (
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
              )}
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
              <span className="ide-tw-title">{sidebarTitle}</span>
            </div>
            <ScrollArea className="ide-tw-scroll">
              <div className="ide-tw-body">{sidebarBody}</div>
            </ScrollArea>
          </aside>
        </div>
      )}

      <StatusBar
        left={statusLeft}
        right={
          <StatusBarItem>
            <GitBranch size={12} /> main @ r{latest}
          </StatusBarItem>
        }
      />

      <Dialog
        open={!!viewerEntry}
        onOpenChange={(next) => {
          if (!next) setViewerPath(null)
        }}
      >
        {viewerEntry && (
          <DialogContent fullScreen className="ide-viewer-dialog" showCloseButton={false}>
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
        canWrite={canWrite}
        canForce={canForceLock}
        currentUserId={meQuery.data?.user.id}
        memberNames={authorNames}
      />

      {canWrite && (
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
    </main>
  )
}
