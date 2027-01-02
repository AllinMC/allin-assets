import { PageLayoutTools, ActivityPanes, useWorkbench } from '@/components/studio/workbench'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  GitBranch,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Upload,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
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
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SearchField,
  StatusBar,
  ToolWindow,
} from '@allin-assets/ui'
import { ACTION_META, fileTypeLabel, formatBytes, formatTime, STATUS_META } from '@/lib/format'
import { can } from '@/lib/permissions'
import { NewSubmissionDialog } from '@/components/new-submission-dialog'
import { AssetContextMenu } from '@/components/repo/asset-context-menu'
import { AssetEditor } from '../studio/asset-editor'
import { FilePreview } from '@/components/repo/file-preview'
import { FileTypeIcon } from '@/components/repo/file-type-icon'
import { StatusPopover } from '@/components/ide/status-popover'
import { LocksDialog } from '@/components/repo/locks-dialog'
import { EditableAddressBar } from '@/components/repo/editable-address-bar'
import { RepoBreadcrumb } from '@/components/repo/repo-breadcrumb'
import { RepoCommitView } from '@/components/repo/repo-commit-view'
import {
  DirectoryMenu,
  DirectoryTabsBar,
  useDirectoryTabs,
  type DirectoryPane,
} from '@/components/repo/repo-directory-tabs'
import { RepoVersionPage } from '@/components/repo/repo-version-page'
import {
  RepoFileGrid,
  RepoFileIcons,
  RepoFileTable,
  type RepoSortDir,
  type RepoSortKey,
} from '@/components/repo/repo-files-view'
import { RepoDetailPanel } from '@/components/repo/repo-detail-panel'
import { ResizableDetailDock } from '@/components/repo/repo-detail-dock'
import {
  PreviewWindowsDock,
  PreviewWindowsLayer,
  usePreviewWindows,
} from '@/components/repo/preview-windows'
import { RepoReviewPage } from '@/components/repo/repo-review-page'
import { RepoReviewView } from '@/components/repo/repo-review-view'
import {
  buildRepoListing,
  CATEGORY_KEYS,
  CATEGORY_META,
  categoryOf,
  parseCategory,
  type AssetCat,
} from '@/lib/repo-explorer'
import { useAssetSelection } from '@/lib/use-asset-selection'

type ViewMode = 'thumb' | 'icon' | 'list'

const EMPTY_ENTRIES: TreeEntry[] = []
const EMPTY_DIFF: DiffEntry[] = []

function dirname(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

function basename(path: string): string {
  return path.split('/').pop() ?? path
}

function formatOptionalTime(value?: string | null): string {
  return value ? formatTime(value) : '—'
}

function sortRepoListing(
  listing: ReturnType<typeof buildRepoListing>,
  sortKey: RepoSortKey,
  sortDir: RepoSortDir,
  revisionTime: string | null,
) {
  const order = sortDir === 'asc' ? 1 : -1
  const timeOf = (value?: string | null) => value ?? revisionTime ?? ''

  const files = [...listing.files]
  files.sort((a, b) => {
    let diff = 0
    if (sortKey === 'name') {
      diff = basename(a.path).localeCompare(basename(b.path), 'zh-CN')
    } else if (sortKey === 'size') {
      diff = a.size - b.size
    } else if (sortKey === 'type') {
      diff = fileTypeLabel(a.path, a.modelFormat).localeCompare(
        fileTypeLabel(b.path, b.modelFormat),
        'zh-CN',
      )
    } else if (sortKey === 'date') {
      diff = timeOf(a.modifiedAt).localeCompare(timeOf(b.modifiedAt))
    } else if (sortKey === 'created') {
      diff = (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
    }
    if (diff === 0) diff = a.path.localeCompare(b.path)
    return diff * order
  })

  const folders = [...listing.folders]
  folders.sort((a, b) => {
    let diff = 0
    if (sortKey === 'name') {
      diff = a.name.localeCompare(b.name, 'zh-CN')
    } else if (sortKey === 'size') {
      diff = (a.size ?? 0) - (b.size ?? 0)
    } else if (sortKey === 'date') {
      diff = timeOf(a.modifiedAt).localeCompare(timeOf(b.modifiedAt))
    } else if (sortKey === 'created') {
      diff = (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
    }
    if (diff === 0) diff = a.path.localeCompare(b.path)
    return diff * order
  })

  return { folders, files }
}

/** 仓库工作台（桌面端 / Web）：资源管理器（目录 / 分类 / 多视图 / 预览）+ 版本管理（修订 / 变更 / 历史 / 审批） */
export function RepoWorkspace() {
  const { org: orgSlug = '', repo: repoSlug = '' } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const previewWindows = usePreviewWindows()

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
  const isVersionPage = viewParam === 'git'
  const isReviewPage = viewParam === 'review'
  const catParam = parseCategory(searchParams.get('cat'))
  const fileParam = searchParams.get('file')
  // 深链可能只带 file：自动定位到文件所在目录，避免当前目录列表里看不到选中项
  const dirParam = searchParams.get('dir') || (fileParam ? dirname(fileParam) : '')
  const revParamRaw = searchParams.get('rev')
  const revParam = revParamRaw ? Number(revParamRaw) : undefined
  const commitParamRaw = searchParams.get('commit')
  const commitParam = commitParamRaw ? Number(commitParamRaw) : undefined
  const reviewParam = searchParams.get('submission')
  const uploadParam = searchParams.get('upload')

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

  const [detailsOpen, setDetailsOpen] = useState(true)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [locksOpen, setLocksOpen] = useState(false)
  const [folderMenu, setFolderMenu] = useState<{ x: number; y: number; path: string } | null>(null)
  const cacheKey = ['explorer-ui', orgSlug, repoSlug] as const
  const [previous] = useState(() =>
    queryClient.getQueryData<{
      view: ViewMode
      sort: RepoSortKey
      direction: RepoSortDir
      filter: string
      dir: string
      category: string | null
      file: string | null
      stack: string[]
      pos: number
    }>(cacheKey),
  )
  const samePlace =
    previous &&
    previous.dir === dirParam &&
    previous.category === catParam &&
    previous.file === fileParam
  const [viewMode, setViewMode] = useState<ViewMode>(previous?.view ?? 'thumb')
  const [sortKey, setSortKey] = useState<RepoSortKey>(previous?.sort ?? 'name')
  const [sortDir, setSortDir] = useState<RepoSortDir>(previous?.direction ?? 'asc')
  const [searchQuery, setSearchQuery] = useState(samePlace ? previous.filter : '')
  const showPane = useWorkbench()?.focus
  const [commitDetailRev, setCommitDetailRev] = useState<number | null>(null)
  const [commitSelectedPath, setCommitSelectedPath] = useState<string | null>(null)
  const [commitDialogOpen, setCommitDialogOpen] = useState(false)
  const [secondarySelectedPath, setSecondarySelectedPath] = useState<string | null>(null)

  const navKey = `${orgSlug}/${repoSlug}`
  const [navState, setNavState] = useState<{ key: string; stack: string[]; pos: number }>({
    key: navKey,
    stack: samePlace ? previous.stack : [dirParam],
    pos: samePlace ? previous.pos : 0,
  })
  const pendingNavRef = useRef<{ dir: string; pos: number } | null>(null)
  const nav = navState.key === navKey ? navState : { key: navKey, stack: [dirParam], pos: 0 }

  useLayoutEffect(() => {
    queryClient.setQueryData(['explorer-ui', orgSlug, repoSlug], {
      view: viewMode,
      sort: sortKey,
      direction: sortDir,
      filter: searchQuery,
      dir: dirParam,
      category: catParam,
      file: fileParam,
      stack: navState.stack,
      pos: navState.pos,
    })
  }, [
    queryClient,
    orgSlug,
    repoSlug,
    viewMode,
    sortKey,
    sortDir,
    searchQuery,
    dirParam,
    catParam,
    fileParam,
    navState,
  ])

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

  useEffect(() => {
    if (viewParam === 'review') showPane?.('review')
  }, [viewParam, showPane])
  // 进入审批页但未指定审批单时，自动选中第一张待处理审批单
  useEffect(() => {
    if (viewParam !== 'review' || reviewParam) return
    const first = submissions.find((item) => item.status === 'in_review') ?? submissions[0]
    if (!first) return
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('submission', first.id)
        return next
      },
      { replace: true },
    )
  }, [viewParam, reviewParam, submissions, setSearchParams])

  // 从侧栏快捷操作等入口通过 ?upload=1 打开上传 / 暂存区弹窗
  useEffect(() => {
    if (!uploadParam) return
    setUploadOpen(true)
    const next = new URLSearchParams(searchParams)
    next.delete('upload')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, uploadParam])

  // 目录切换时维护 Windows 资源管理器式的前进 / 后退历史
  useEffect(() => {
    if (catParam) return
    const pending = pendingNavRef.current
    if (pending) {
      pendingNavRef.current = null
      setNavState((state) => {
        const current = state.key === navKey ? state : { key: navKey, stack: [dirParam], pos: 0 }
        return {
          key: navKey,
          stack: current.stack,
          pos: Math.min(pending.pos, current.stack.length - 1),
        }
      })
      return
    }
    setNavState((state) => {
      const current = state.key === navKey ? state : { key: navKey, stack: [dirParam], pos: 0 }
      if (current.stack[current.pos] === dirParam) return state.key === navKey ? state : current
      return {
        key: navKey,
        stack: [...current.stack.slice(0, current.pos + 1), dirParam],
        pos: current.pos + 1,
      }
    })
  }, [catParam, dirParam, navKey])

  const consumePendingFiles = useCallback(() => setPendingUploadFiles([]), [])

  const searchTerm = searchQuery.trim().toLowerCase()
  const visibleFiles = useMemo(() => {
    let files = entries
    if (catParam) {
      if (catParam !== 'all')
        files = files.filter((entry) => categoryOf(entry.path, entry.modelFormat) === catParam)
    } else if (dirParam) {
      const prefix = `${dirParam}/`
      files = files.filter((entry) => entry.path.startsWith(prefix))
    }
    if (searchTerm) files = files.filter((entry) => entry.path.toLowerCase().includes(searchTerm))
    return files
  }, [entries, catParam, dirParam, searchTerm])

  const revisionTime = revisions.find((item) => item.number === viewRev)?.createdAt ?? null

  const listing = useMemo(() => {
    if (catParam || searchTerm) return { folders: [], files: visibleFiles }
    return buildRepoListing(entries, dirParam)
  }, [catParam, dirParam, entries, searchTerm, visibleFiles])

  const sortedListing = useMemo(
    () => sortRepoListing(listing, sortKey, sortDir, revisionTime),
    [listing, revisionTime, sortDir, sortKey],
  )

  const updateParams = (patch: Record<string, string | number | null | undefined>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    // 文件选择与双击打开可以在同一轮路由更新里完成。同步选中项时不要抢走新页签的焦点。
    const selectionOnly = Object.keys(patch).length === 1 && 'file' in patch
    setSearchParams(next, selectionOnly ? { state: { openingDocument: true } } : undefined)
  }

  const directoryTabs = useDirectoryTabs({
    storageKey: `allin:dir-tabs:${orgSlug}/${repoSlug}:workspace`,
    currentDir: catParam ? null : dirParam,
    enabled: !isVersionPage && !isReviewPage,
    onNavigatePrimary: (path) => {
      updateParams({ cat: null, dir: path || null, file: null })
      setSearchQuery('')
    },
  })
  const secondaryDir = directoryTabs.split ? (directoryTabs.secondaryTab?.path ?? '') : null
  const secondaryBaseListing = useMemo(() => {
    if (secondaryDir === null) return null
    const base = buildRepoListing(entries, secondaryDir)
    if (!searchTerm) return base
    return {
      folders: [],
      files: base.files.filter((entry) => entry.path.toLowerCase().includes(searchTerm)),
    }
  }, [entries, searchTerm, secondaryDir])
  const secondaryListing = useMemo(
    () =>
      secondaryBaseListing
        ? sortRepoListing(secondaryBaseListing, sortKey, sortDir, revisionTime)
        : null,
    [revisionTime, secondaryBaseListing, sortDir, sortKey],
  )
  useEffect(() => {
    setSecondarySelectedPath(null)
  }, [secondaryDir])

  const orderedPaths = useMemo(
    () => sortedListing.files.map((entry) => entry.path),
    [sortedListing],
  )
  const selection = useAssetSelection({
    orderedPaths,
    primaryPath: fileParam,
    onPrimaryChange: (path) => {
      updateParams({ file: path })
      if (path) setDetailsOpen(true)
    },
  })
  const visibleCategoryCounts = useMemo(() => {
    const counts: Record<AssetCat, number> = {
      model: 0,
      image: 0,
      audio: 0,
      text: 0,
      other: 0,
    }
    for (const entry of visibleFiles) counts[categoryOf(entry.path, entry.modelFormat)] += 1
    return counts
  }, [visibleFiles])

  const fromProduct = searchParams.get('open')
  const openedFromProduct = useRef('')
  useEffect(() => {
    if (!fromProduct) {
      openedFromProduct.current = ''
      return
    }
    if (!orgQuery.data || !repoQuery.data || !fileParam || isReviewPage || isVersionPage) return
    const entry = entries.find((item) => item.path === fileParam)
    if (!entry || openedFromProduct.current === fileParam) return
    openedFromProduct.current = fileParam
    const writable =
      can(orgQuery.data.role, 'repo.write') && viewRev === latest && !searchParams.has('rev')
    previewWindows.openWindow({
      id: 'asset:' + entry.sha256 + ':' + entry.path,
      path: entry.path,
      title: basename(entry.path),
      preview: (
        <AssetEditor
          org={orgSlug}
          repo={repoSlug}
          entry={entry}
          writable={writable}
          startEditing={fromProduct === 'edit' && writable}
        >
          <FilePreview org={orgSlug} repo={repoSlug} entry={entry} />
        </AssetEditor>
      ),
    })
    const next = new URLSearchParams(searchParams)
    next.delete('open')
    setSearchParams(next, { replace: true, state: { openingDocument: true } })
  })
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
              <Link to="/" style={{ color: 'var(--ide-link)' }}>
                ← 返回概览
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
  const pendingSubmissions = submissions.filter((item) => item.status === 'in_review')
  const pendingCount = pendingSubmissions.length
  const selectedEntry = selection.activePath
    ? (entries.find((entry) => entry.path === selection.activePath) ?? null)
    : null
  const selectedEntries = selection.selectedPaths
    .map((path) => entries.find((entry) => entry.path === path) ?? null)
    .filter((entry): entry is TreeEntry => entry !== null)
  const secondarySelectedEntry =
    secondarySelectedPath && secondaryListing
      ? (secondaryListing.files.find((entry) => entry.path === secondarySelectedPath) ?? null)
      : null
  const previewEntry = selectedEntry
  const changeSummary = { add: 0, modify: 0, delete: 0 }
  for (const entry of diffEntries) changeSummary[entry.action] += 1
  const existingPaths = new Set((latestTreeQuery.data?.entries ?? []).map((entry) => entry.path))
  const previewEntryLock = previewEntry
    ? (locks.find((lock) => lock.path === previewEntry.path) ?? null)
    : null
  const historical = viewRev !== latest
  const versionError = diffQuery.isError
    ? ((diffQuery.error as Error | null)?.message ?? '加载失败')
    : null
  const viewRevision = revisions.find((item) => item.number === viewRev) ?? null

  const selectCategory = (cat: 'all' | AssetCat) => {
    updateParams({ cat, dir: null, file: null })
    setSearchQuery('')
  }

  const selectDir = (path: string) => {
    updateParams({ cat: null, dir: path || null, file: null })
    setSearchQuery('')
  }

  const jumpAddress = (target: { scope: 'assets' | 'staging'; dir: string }) => {
    if (target.scope === 'staging') {
      navigate(
        `/${orgSlug}/${repoSlug}/staging${target.dir ? `?dir=${encodeURIComponent(target.dir)}` : ''}`,
      )
      return
    }
    updateParams({ cat: null, dir: target.dir || null, file: null })
    setSearchQuery('')
  }

  const openFolderContextMenu = (path: string, event: ReactMouseEvent<Element>) => {
    event.preventDefault()
    event.stopPropagation()
    setFolderMenu({ x: event.clientX, y: event.clientY, path })
  }

  const goHistory = (position: number) => {
    if (position < 0 || position >= nav.stack.length) return
    const target = nav.stack[position] ?? ''
    if (target === dirParam) {
      setNavState({ key: navKey, stack: nav.stack, pos: position })
      setSearchQuery('')
      return
    }
    pendingNavRef.current = { dir: target, pos: position }
    updateParams({ cat: null, dir: target || null, file: null })
    setSearchQuery('')
  }

  const goBack = () => goHistory(nav.pos - 1)
  const goForward = () => goHistory(nav.pos + 1)
  const goUp = () => {
    if (catParam || !dirParam) return
    selectDir(dirname(dirParam))
  }

  const jumpToFile = (path: string) => {
    updateParams({ cat: null, dir: dirname(path) || null, file: path })
    setSearchQuery('')
  }

  const openPreview = (path: string, syncUrl = true) => {
    setDetailsOpen(true)
    if (syncUrl && fileParam !== path) updateParams({ file: path })
  }

  const openPreviewTreeWindow = (entry: TreeEntry) => {
    previewWindows.openWindow({
      id: `asset:${entry.sha256}:${entry.path}`,
      path: entry.path,
      title: basename(entry.path),
      preview: (
        <AssetEditor
          org={orgSlug}
          repo={repoSlug}
          entry={entry}
          writable={canWrite && !historical && !isVersionPage && !isReviewPage}
        >
          <FilePreview org={orgSlug} repo={repoSlug} entry={entry} />
        </AssetEditor>
      ),
    })
  }

  const openPreviewWindow = (path: string) => {
    const entry = entries.find((item) => item.path === path)
    if (entry) openPreviewTreeWindow(entry)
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

  const openVersionFiles = (number: number) => {
    updateParams({
      view: null,
      rev: number === latest ? null : number,
      commit: null,
      file: null,
      dir: null,
      cat: null,
    })
    setSearchQuery('')
  }

  const openReview = (id: string) => {
    updateParams({
      view: 'review',
      submission: id,
      cat: null,
      dir: null,
      file: null,
      rev: null,
      commit: null,
    })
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
    showPane?.('review')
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
  const revisionOptions = revisionNumbers.map((number) => {
    const item = revisions.find((entry) => entry.number === number) ?? null
    return {
      number,
      message: item?.message?.trim() || (number === latest ? '当前主线修订' : `修订单 r${number}`),
      authorId: item?.authorId ?? '',
      createdAt: item?.createdAt ?? '',
    }
  })
  const currentRevision = revisions.find((item) => item.number === viewRev) ?? null
  const addressPath = catParam
    ? `/${orgSlug}/${repoSlug}?cat=${catParam}`
    : `/${orgSlug}/${repoSlug}${dirParam ? `/${dirParam}` : ''}`

  const uploadBaseDir = catParam ? '' : dirParam
  const relativeTo = catParam ? '' : dirParam
  const scopeLabel = catParam
    ? `分类 · ${catParam === 'all' ? '全部素材' : CATEGORY_META[catParam].label}`
    : dirParam
      ? `/${dirParam}`
      : '全部素材'
  const splitActive = !catParam && directoryTabs.split

  const renderSplitPane = (
    pane: DirectoryPane,
    path: string,
    paneListing: ReturnType<typeof buildRepoListing>,
    selectedPath: string | null,
    selectedPaths: string[],
    handlers: {
      onOpenFolder: (path: string) => void
      onSelectFile: (path: string, event: ReactMouseEvent<Element>) => void
      onOpenFile: (path: string) => void
      onContextMenu?: (path: string, event: ReactMouseEvent<Element>) => void
      onFolderContextMenu?: (path: string, event: ReactMouseEvent<Element>) => void
    },
  ) => {
    const focused = directoryTabs.focusedPane === pane
    const segments = path.split('/').filter(Boolean)
    const paneLabel = pane === 'primary' ? '左' : '右'
    return (
      <section
        key={pane}
        className={cn('ws-dir-pane', focused && 'focused')}
        aria-label={`${paneLabel}侧目录窗格 ${path ? `/${path}` : '/'}`}
        onMouseDown={() => directoryTabs.setFocusedPane(pane)}
        onClick={() => directoryTabs.setFocusedPane(pane)}
      >
        <div className="ws-dir-pane-head">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={!path}
            onClick={() => handlers.onOpenFolder(dirname(path))}
            aria-label={`${paneLabel}侧目录上一级`}
            title="上一级"
          >
            <ArrowUp size={13} />
          </Button>
          <FolderOpen size={13} className="ws-dir-pane-icon" />
          <div className="ws-dir-pane-crumbs">
            <button
              type="button"
              className={cn('ws-dir-pane-crumb', !path && 'current')}
              onClick={() => handlers.onOpenFolder('')}
            >
              全部素材
            </button>
            {segments.map((segment, index) => {
              const partial = segments.slice(0, index + 1).join('/')
              return (
                <span key={partial} style={{ display: 'contents' }}>
                  <span className="csep">›</span>
                  <button
                    type="button"
                    className={cn('ws-dir-pane-crumb', partial === path && 'current')}
                    onClick={() => handlers.onOpenFolder(partial)}
                  >
                    {segment}
                  </button>
                </span>
              )
            })}
          </div>
          <span className="ide-grow" />
          <span className="ws-dir-pane-count">
            {paneListing.folders.length} 个文件夹 · {paneListing.files.length} 个文件
          </span>
        </div>
        <div className="ws-dir-pane-body">
          {latest === 0 ? (
            <div className="ide-diff-empty" style={{ gap: 8 }}>
              <Upload size={22} />
              <div>仓库还没有修订</div>
            </div>
          ) : paneListing.files.length === 0 && paneListing.folders.length === 0 ? (
            <div className="ide-diff-empty" style={{ gap: 8 }}>
              <div>{searchTerm ? '没有匹配的素材' : '这个目录下暂无素材'}</div>
            </div>
          ) : viewMode === 'thumb' ? (
            <div className="ide-file-grid-wrap">
              <RepoFileGrid
                org={orgSlug}
                repo={repoSlug}
                folders={paneListing.folders}
                files={paneListing.files}
                selectedPath={selectedPath}
                selectedPaths={selectedPaths}
                statusByPath={statusByPath}
                lockedPaths={lockedPaths}
                relativeTo={path}
                onOpenFolder={handlers.onOpenFolder}
                onSelectFile={handlers.onSelectFile}
                onOpenFile={handlers.onOpenFile}
                onContextMenu={handlers.onContextMenu}
                onFolderContextMenu={handlers.onFolderContextMenu}
              />
            </div>
          ) : viewMode === 'icon' ? (
            <div className="ws-icon-wrap">
              <RepoFileIcons
                org={orgSlug}
                repo={repoSlug}
                folders={paneListing.folders}
                files={paneListing.files}
                selectedPath={selectedPath}
                selectedPaths={selectedPaths}
                statusByPath={statusByPath}
                lockedPaths={lockedPaths}
                relativeTo={path}
                onOpenFolder={handlers.onOpenFolder}
                onSelectFile={handlers.onSelectFile}
                onOpenFile={handlers.onOpenFile}
                onContextMenu={handlers.onContextMenu}
                onFolderContextMenu={handlers.onFolderContextMenu}
              />
            </div>
          ) : (
            <div className="win-table-wrap">
              <RepoFileTable
                folders={paneListing.folders}
                files={paneListing.files}
                selectedPath={selectedPath}
                selectedPaths={selectedPaths}
                statusByPath={statusByPath}
                lockedPaths={lockedPaths}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={handleSort}
                relativeTo={path}
                revisionTime={revisionTime}
                onOpenFolder={handlers.onOpenFolder}
                onSelectFile={handlers.onSelectFile}
                onOpenFile={handlers.onOpenFile}
                onContextMenu={handlers.onContextMenu}
                onFolderContextMenu={handlers.onFolderContextMenu}
              />
            </div>
          )}
        </div>
      </section>
    )
  }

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
          <div>
            松开鼠标上传到「{uploadBaseDir ? `${repo.name} / ${uploadBaseDir}` : repo.name}」
          </div>
          <div className="ide-hint">文件会加入新的提交</div>
        </div>
      )}

      <header className="ws-header-row repo-bar">
        <div className="ws-header-repo">
          <RepoBreadcrumb
            org={orgSlug}
            repo={repoSlug}
            repoName={repo.name}
            destination="workspace"
          />
        </div>

        {latest > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn('ws-rev-trigger', historical && 'history')}
                aria-label="选择修订"
                title="查看并切换修订版本"
              >
                <GitBranch size={13} />
                <span className="ws-rev-trigger-num">r{viewRev}</span>
                <span className="ws-rev-trigger-msg">
                  {currentRevision?.message?.trim() ||
                    (historical ? '历史版本快照' : '当前主线修订')}
                </span>
                <span className={cn('ws-rev-trigger-tag', historical && 'history')}>
                  {historical ? '历史' : '主线'}
                </span>
                <ChevronDown size={13} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[330px] p-1">
              <DropdownMenuLabel className="ws-rev-menu-head">
                <span>选择查看修订</span>
                <span>{revisionOptions.length} 个版本</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {revisionOptions.map((item) => {
                const active = item.number === viewRev
                const live = item.number === latest
                const author = item.authorId
                  ? (authorNames.get(item.authorId) ?? item.authorId)
                  : ''
                return (
                  <DropdownMenuItem
                    key={item.number}
                    className={cn('ws-rev-option', active && 'on')}
                    onSelect={() => switchRevision(item.number)}
                  >
                    <span className="ws-rev-option-num">r{item.number}</span>
                    <span className="ws-rev-option-main">
                      <span className="ws-rev-option-msg">{item.message}</span>
                      <span className="ws-rev-option-meta">
                        <span className={cn('ws-rev-pill', live ? 'live' : 'old')}>
                          {live ? '当前主线' : '历史快照'}
                        </span>
                        {author && <span>{author}</span>}
                        {item.createdAt && <span>{formatTime(item.createdAt)}</span>}
                        {active && <span className="ws-rev-viewing">正在查看</span>}
                      </span>
                    </span>
                    {active && <Check size={13} className="ws-rev-check" />}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <span className="ide-grow" />
        {!isVersionPage && !isReviewPage && (
          <div className="repo-commands">
            <DirectoryMenu controller={catParam ? undefined : directoryTabs}>
              <DropdownMenuItem onSelect={() => setLocksOpen(true)}>
                <Lock />
                文件锁{locks.length > 0 ? ' · ' + locks.length : ''}
              </DropdownMenuItem>
            </DirectoryMenu>
            {canWrite && !historical && (
              <Button size="sm" aria-label="上传并提交" onClick={() => setUploadOpen(true)}>
                <Upload size={14} />
                <span>上传并提交</span>
              </Button>
            )}
          </div>
        )}
        <PageLayoutTools />
      </header>
      {!isVersionPage && !isReviewPage && !catParam && (
        <DirectoryTabsBar
          rootLabel="全部素材"
          tabs={directoryTabs.tabs}
          activeId={directoryTabs.activeId}
          secondaryId={directoryTabs.secondaryId}
          split={directoryTabs.split}
          onReorder={directoryTabs.reorder}
          onActivate={directoryTabs.activateTab}
          onClose={directoryTabs.closeTab}
          onAdd={() => directoryTabs.addTab('')}
          onToggleSplit={directoryTabs.toggleSplit}
        />
      )}
      <div className="ide-explorer">
        <div className="ide-explorer-main">
          {isVersionPage ? (
            <RepoVersionPage
              org={orgSlug}
              repo={repoSlug}
              revisions={revisions}
              latest={latest}
              viewRev={viewRev}
              historical={historical}
              authorNames={authorNames}
              entries={diffEntries}
              loading={diffQuery.isLoading}
              error={versionError}
              canUpload={canWrite && !historical}
              onSelectRevision={(number) => switchRevision(number, true)}
              onBackLatest={() => switchRevision(latest, true)}
              onRefresh={refreshAll}
              onUpload={() => setUploadOpen(true)}
              onViewFiles={openVersionFiles}
              onPreviewWindow={openPreviewTreeWindow}
            />
          ) : isReviewPage ? (
            <RepoReviewPage
              org={orgSlug}
              repo={repoSlug}
              authorNames={authorNames}
              detail={reviewDetailQuery.data ?? null}
              loading={reviewDetailQuery.isLoading}
              error={
                reviewDetailQuery.isError
                  ? ((reviewDetailQuery.error as Error | null)?.message ?? '加载失败')
                  : null
              }
              canReview={canReview}
              filePath={fileParam}
              dirPath={dirParam}
              onLocationChange={(dir, file) =>
                updateParams({
                  view: 'review',
                  submission: reviewParam,
                  dir: dir || null,
                  file: file || null,
                })
              }
              onRefresh={() => {
                void submissionsQuery.refetch()
                if (reviewParam) void reviewDetailQuery.refetch()
              }}
            />
          ) : (
            <>
              <div className="ws-topbar">
                <div className="win-nav-btns">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={goBack}
                    disabled={!!catParam || nav.pos <= 0}
                    aria-label="后退"
                    title="后退"
                  >
                    <ArrowLeft size={14} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={goForward}
                    disabled={!!catParam || nav.pos >= nav.stack.length - 1}
                    aria-label="前进"
                    title="前进"
                  >
                    <ArrowRight size={14} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={goUp}
                    disabled={!!catParam || !dirParam}
                    aria-label="上一级"
                    title="上一级"
                  >
                    <ArrowUp size={14} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={refreshAll}
                    aria-label="刷新"
                    title="刷新"
                  >
                    <RefreshCw size={14} />
                  </Button>
                </div>
                <EditableAddressBar
                  org={orgSlug}
                  repo={repoSlug}
                  scope="assets"
                  dir={catParam ? '' : dirParam}
                  onJump={jumpAddress}
                  onCopy={() => void copyText(addressPath)}
                  title={`当前地址：${addressPath}`}
                >
                  <div className="ide-crumbs win-crumbs">
                    {catParam ? (
                      <>
                        <button
                          type="button"
                          className="win-crumb"
                          onClick={() => selectCategory('all')}
                        >
                          分类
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
                          全部素材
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
                                  aria-current={partial === dirParam ? 'location' : undefined}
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
                </EditableAddressBar>
                <div className="ws-subbar">
                  <SearchField
                    className="ws-search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="搜索素材…"
                    aria-label="搜索素材"
                  />

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" aria-label="排序" title="排序">
                        <ArrowUpDown size={14} />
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
                        <DropdownMenuRadioItem value="created">创建日期</DropdownMenuRadioItem>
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
                      { value: 'list' as const, label: '详细信息视图', icon: List },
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
              </div>

              {historical && (
                <div className="ws-history-bar">
                  <span>正在查看历史版本 r{viewRev}（只读）</span>
                  <button type="button" onClick={() => switchRevision(latest, true)}>
                    回到主线 r{latest}
                  </button>
                </div>
              )}

              <div className={cn('ide-explorer-content', splitActive && 'split')}>
                {splitActive ? (
                  <div className="ws-split-view">
                    {renderSplitPane(
                      'primary',
                      dirParam,
                      sortedListing,
                      selectedEntry?.path ?? null,
                      selection.selectedPaths,
                      {
                        onOpenFolder: selectDir,
                        onSelectFile: selection.selectItem,
                        onOpenFile: openPreviewWindow,
                        onContextMenu: selection.openContextMenu,
                        onFolderContextMenu: openFolderContextMenu,
                      },
                    )}
                    {renderSplitPane(
                      'secondary',
                      secondaryDir ?? '',
                      secondaryListing ?? { folders: [], files: [] },
                      secondarySelectedEntry?.path ?? null,
                      secondarySelectedEntry ? [secondarySelectedEntry.path] : [],
                      {
                        onOpenFolder: directoryTabs.navigateSecondary,
                        onSelectFile: (path) => {
                          setSecondarySelectedPath(path)
                          directoryTabs.setFocusedPane('secondary')
                          openPreview(path)
                        },
                        onOpenFile: openPreviewWindow,
                      },
                    )}
                  </div>
                ) : (
                  <>
                    {latest === 0 ? (
                      <div className="ide-diff-empty" style={{ gap: 8 }}>
                        <Upload size={22} />
                        <div>仓库还没有修订</div>
                        <div className="ide-hint" style={{ maxWidth: 360 }}>
                          上传文件创建第一张审批单；评审通过并合并后会生成 r1。
                        </div>
                        {canWrite && !historical && (
                          <Button onClick={() => setUploadOpen(true)}>
                            <Upload size={14} /> 上传并提交
                          </Button>
                        )}
                      </div>
                    ) : sortedListing.files.length === 0 && sortedListing.folders.length === 0 ? (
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
                          folders={sortedListing.folders}
                          files={sortedListing.files}
                          selectedPath={selectedEntry?.path ?? null}
                          selectedPaths={selection.selectedPaths}
                          statusByPath={statusByPath}
                          lockedPaths={lockedPaths}
                          relativeTo={relativeTo}
                          onOpenFolder={selectDir}
                          onSelectFile={selection.selectItem}
                          onOpenFile={openPreviewWindow}
                          onContextMenu={selection.openContextMenu}
                          onFolderContextMenu={openFolderContextMenu}
                        />
                      </div>
                    ) : viewMode === 'icon' ? (
                      <div className="ws-icon-wrap">
                        <RepoFileIcons
                          org={orgSlug}
                          repo={repoSlug}
                          folders={sortedListing.folders}
                          files={sortedListing.files}
                          selectedPath={selectedEntry?.path ?? null}
                          selectedPaths={selection.selectedPaths}
                          statusByPath={statusByPath}
                          lockedPaths={lockedPaths}
                          relativeTo={relativeTo}
                          onOpenFolder={selectDir}
                          onSelectFile={selection.selectItem}
                          onOpenFile={openPreviewWindow}
                          onContextMenu={selection.openContextMenu}
                          onFolderContextMenu={openFolderContextMenu}
                        />
                      </div>
                    ) : (
                      <div className="win-table-wrap">
                        <RepoFileTable
                          folders={sortedListing.folders}
                          files={sortedListing.files}
                          selectedPath={selectedEntry?.path ?? null}
                          selectedPaths={selection.selectedPaths}
                          statusByPath={statusByPath}
                          lockedPaths={lockedPaths}
                          sortKey={sortKey}
                          sortDir={sortDir}
                          onSort={handleSort}
                          relativeTo={relativeTo}
                          revisionTime={revisionTime}
                          onOpenFolder={selectDir}
                          onSelectFile={selection.selectItem}
                          onOpenFile={openPreviewWindow}
                          onContextMenu={selection.openContextMenu}
                          onFolderContextMenu={openFolderContextMenu}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {!isVersionPage && !isReviewPage && detailsOpen && (
          <ResizableDetailDock storageKey={`allin:detail-width:${orgSlug}/${repoSlug}`}>
            <ToolWindow
              side="right"
              title="详情"
              actions={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setDetailsOpen(false)}
                  aria-label="收起预览面板"
                  title="收起预览面板"
                >
                  <PanelRightClose size={14} />
                </Button>
              }
            >
              <div className="ws-insp">
                <RepoDetailPanel
                  preview={
                    previewEntry ? (
                      <FilePreview org={orgSlug} repo={repoSlug} entry={previewEntry} compact />
                    ) : undefined
                  }
                  icon={
                    previewEntry ? (
                      <FileTypeIcon
                        modelFormat={previewEntry.modelFormat}
                        path={previewEntry.path}
                        size={16}
                      />
                    ) : undefined
                  }
                  name={previewEntry ? basename(previewEntry.path) : undefined}
                  actions={
                    previewEntry ? (
                      <>
                        <Button variant="ghost" size="icon-xs" asChild>
                          <a
                            href={objectUrl(orgSlug, repoSlug, previewEntry.sha256)}
                            download={basename(previewEntry.path)}
                            aria-label={`下载 ${basename(previewEntry.path)}`}
                            title="下载"
                          >
                            <Download size={14} />
                          </a>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => void copyText(previewEntry.path)}
                          aria-label="复制路径"
                          title="复制路径"
                        >
                          <Copy size={14} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => openPreviewTreeWindow(previewEntry)}
                          aria-label="打开素材页签"
                          title="打开素材页签"
                        >
                          <ExternalLink size={14} />
                        </Button>
                      </>
                    ) : undefined
                  }
                  info={
                    previewEntry
                      ? [
                          {
                            label: '类型',
                            value: fileTypeLabel(previewEntry.path, previewEntry.modelFormat),
                          },
                          { label: '大小', value: formatBytes(previewEntry.size) },
                          {
                            label: '修改日期',
                            value: formatOptionalTime(previewEntry.modifiedAt ?? revisionTime),
                          },
                          {
                            label: '创建日期',
                            value: formatOptionalTime(previewEntry.createdAt),
                          },
                          {
                            label: '位置',
                            value: dirname(previewEntry.path) || '仓库根目录',
                          },
                          { label: '修订', value: `r${viewRev}` },
                          {
                            label: '状态',
                            value:
                              statusByPath.get(previewEntry.path) !== undefined
                                ? ACTION_META[statusByPath.get(previewEntry.path)!].label
                                : '未修改',
                          },
                          {
                            label: 'SHA-256',
                            value: `${previewEntry.sha256.slice(0, 16)}…`,
                          },
                          ...(previewEntryLock
                            ? [
                                {
                                  label: '锁定',
                                  value: `${authorNames.get(previewEntryLock.holderId) ?? previewEntryLock.holderId.slice(0, 8)} · 至 ${formatTime(previewEntryLock.expiresAt)}`,
                                },
                              ]
                            : []),
                        ]
                      : []
                  }
                  extra={
                    previewEntry ? (
                      <>
                        <button
                          type="button"
                          className="wb-open"
                          onClick={() => openPreviewTreeWindow(previewEntry)}
                        >
                          <ExternalLink size={14} />
                          {historical ? '打开只读页签' : '在编辑区打开'}
                        </button>
                        {previewEntryLock && (
                          <div className="ws-lock-box">
                            <Lock size={12} />
                            文件已锁定，解锁后才能提交或合并。
                          </div>
                        )}
                      </>
                    ) : undefined
                  }
                  empty={!previewEntry ? <span>单击查看详情，双击打开素材页签</span> : undefined}
                />
              </div>
            </ToolWindow>
          </ResizableDetailDock>
        )}
        {!isVersionPage && !isReviewPage && !detailsOpen && (
          <button
            type="button"
            className="ws-dock-reopen"
            onClick={() => setDetailsOpen(true)}
            aria-label="展开预览面板"
            title="展开预览面板"
          >
            <PanelRightOpen size={15} />
            <span>预览</span>
          </button>
        )}
        <PreviewWindowsLayer controller={previewWindows} />
      </div>

      <PreviewWindowsDock controller={previewWindows} />

      <ActivityPanes
        counts={{
          changes: diffEntries.length,
          history: revisions.length,
          review: submissions.length,
        }}
      >
        {(drawerTab) => (
          <div className="ws-drawer-body">
            {drawerTab === 'review' && (
              <div className="ws-review-tools">
                <Button
                  type="button"
                  size="xs"
                  onClick={() => setUploadOpen(true)}
                  disabled={!canWrite || historical}
                >
                  <Upload size={12} /> 上传资源并提交审批
                </Button>
                {(!canWrite || historical) && (
                  <span className="ws-review-tools-hint">
                    {historical ? '历史版本只读，切回主线后可提交' : '当前角色没有仓库写入权限'}
                  </span>
                )}
              </div>
            )}
            {drawerTab === 'changes' &&
              (diffEntries.length === 0 ? (
                <div className="ws-drawer-empty ws-drawer-empty-rich">
                  <GitBranch size={18} />
                  <span>当前修订没有文件变更</span>
                  <span className="ide-hint">提交并合并新的审批单后，这里会列出变更文件。</span>
                </div>
              ) : (
                <div className="ws-change-panel">
                  <div className="ws-changes-summary">
                    {(
                      [
                        ['add', '新增', changeSummary.add],
                        ['modify', '修改', changeSummary.modify],
                        ['delete', '删除', changeSummary.delete],
                      ] as const
                    )
                      .filter(([, , count]) => count > 0)
                      .map(([action, label, count]) => (
                        <span key={action} className={cn('ws-change-stat', action)}>
                          <i /> {label} {count}
                        </span>
                      ))}
                  </div>
                  <div className="ws-change-list">
                    {diffEntries.map((entry) => (
                      <button
                        key={entry.path}
                        type="button"
                        className="ws-change-row"
                        disabled={entry.action === 'delete'}
                        onClick={() => jumpToFile(entry.path)}
                        onDoubleClick={() => {
                          if (entry.action !== 'delete') openPreviewWindow(entry.path)
                        }}
                        title={
                          entry.action === 'delete'
                            ? `${entry.path}（已删除）`
                            : `${entry.path} · 双击在预览页签打开`
                        }
                      >
                        <Badge variant="outline" className={ACTION_META[entry.action].className}>
                          {ACTION_META[entry.action].letter}
                        </Badge>
                        <span className="ws-change-name">{basename(entry.path)}</span>
                        <span className="ws-change-path">{entry.path}</span>
                        <span className="ide-grow" />
                        <span className="ws-change-kind">{ACTION_META[entry.action].label}</span>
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
                      className={cn('ws-review-row', reviewParam === item.id && 'on')}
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
                      <span className="ws-review-open">
                        {reviewParam === item.id ? '当前查看' : '查看审批单'}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
          </div>
        )}
      </ActivityPanes>

      <StatusBar
        left={
          isVersionPage ? (
            <span>
              {revisions.length} 个修订 ·{' '}
              {historical ? `历史版本 r${viewRev} · 只读` : `当前主线 r${viewRev}`}
            </span>
          ) : isReviewPage ? (
            <span>
              {submissions.length} 个审批单 · {pendingCount} 个待审批
            </span>
          ) : (
            <>
              <StatusPopover
                ariaLabel="素材范围与统计"
                trigger={
                  <>
                    {visibleFiles.length} 个素材 · {scopeLabel}
                  </>
                }
                onClick={() => navigate(`/${orgSlug}/${repoSlug}?tab=overview`)}
                popover={(close) => (
                  <div className="st-pop">
                    <div className="st-pop-head">
                      <b>素材范围</b>
                      <span>{scopeLabel}</span>
                    </div>
                    <div className="st-stat-grid">
                      <div>
                        <b>{visibleFiles.length}</b>
                        <span>当前可见</span>
                      </div>
                      <div>
                        <b>{revisions.length}</b>
                        <span>修订总数</span>
                      </div>
                      <div>
                        <b>{locks.length}</b>
                        <span>文件锁</span>
                      </div>
                    </div>
                    {visibleFiles.length > 0 && (
                      <div className="st-chips">
                        {CATEGORY_KEYS.filter((key) => visibleCategoryCounts[key] > 0).map(
                          (key) => (
                            <span key={key} className="st-chip">
                              <i style={{ background: CATEGORY_META[key].color }} />
                              {CATEGORY_META[key].label} {visibleCategoryCounts[key]}
                            </span>
                          ),
                        )}
                      </div>
                    )}
                    <div className="st-actions">
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          close()
                          navigate(`/${orgSlug}/${repoSlug}?tab=overview`)
                        }}
                      >
                        打开仓库概览
                      </Button>
                    </div>
                  </div>
                )}
              />
              {selectedEntries.length > 0 && (
                <StatusPopover
                  ariaLabel="已选择素材"
                  className="ide-optional"
                  trigger={<>已选择 {selectedEntries.length} 项</>}
                  onClick={() => {
                    if (selectedEntry) openPreview(selectedEntry.path)
                  }}
                  popover={(close) => (
                    <div className="st-pop">
                      <div className="st-pop-head">
                        <b>已选择 {selectedEntries.length} 项</b>
                        <span>{selectedEntry ? basename(selectedEntry.path) : '—'}</span>
                      </div>
                      <div className="st-list">
                        {selectedEntries.slice(0, 5).map((entry) => (
                          <div key={entry.path} className="st-row">
                            <span className="st-row-main">
                              <b>{basename(entry.path)}</b>
                              <span>{entry.path}</span>
                            </span>
                            <span className="st-row-meta">{formatBytes(entry.size)}</span>
                          </div>
                        ))}
                      </div>
                      {selectedEntries.length > 5 && (
                        <div className="st-empty">还有 {selectedEntries.length - 5} 项</div>
                      )}
                      <div className="st-actions">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            close()
                            if (selectedEntry) openPreview(selectedEntry.path)
                          }}
                        >
                          查看详情
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            close()
                            void copyText(selectedEntries.map((entry) => entry.path).join('\n'))
                          }}
                        >
                          复制路径
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            close()
                            selection.clearSelection()
                          }}
                        >
                          清除选择
                        </Button>
                      </div>
                    </div>
                  )}
                />
              )}
              {historical && (
                <StatusPopover
                  ariaLabel="历史版本状态"
                  className="ide-optional"
                  trigger={<>历史版本 r{viewRev} · 只读</>}
                  onClick={() => openCommitDetail(viewRev)}
                  popover={(close) => (
                    <div className="st-pop">
                      <div className="st-pop-head">
                        <b>历史版本 r{viewRev}</b>
                        <span>只读</span>
                      </div>
                      {viewRevision ? (
                        <div className="st-revision">
                          <b>{viewRevision.message || '（无提交说明）'}</b>
                          <span>
                            {authorNames.get(viewRevision.authorId) ?? '成员'} ·{' '}
                            {formatTime(viewRevision.createdAt)}
                          </span>
                        </div>
                      ) : (
                        <div className="st-empty">当前修订信息不可用</div>
                      )}
                      <div className="st-actions">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            close()
                            openCommitDetail(viewRev)
                          }}
                        >
                          查看提交详情
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            close()
                            switchRevision(latest, true)
                          }}
                        >
                          回到主线 r{latest}
                        </Button>
                      </div>
                    </div>
                  )}
                />
              )}
            </>
          )
        }
        right={
          <>
            <StatusPopover
              align="right"
              ariaLabel="待审批"
              trigger={<>待审批 {pendingCount}</>}
              onClick={() => {
                showPane?.('review')
              }}
              popover={(close) => (
                <div className="st-pop">
                  <div className="st-pop-head">
                    <b>待审批提交</b>
                    <span>{pendingCount} 项</span>
                  </div>
                  {pendingSubmissions.length === 0 ? (
                    <div className="st-empty">当前没有待审批提交</div>
                  ) : (
                    <div className="st-list">
                      {pendingSubmissions.slice(0, 4).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="st-row st-row-btn"
                          onClick={() => {
                            close()
                            openReview(item.id)
                          }}
                        >
                          <span className="st-row-main">
                            <b>{item.title}</b>
                            <span>
                              {authorNames.get(item.authorId) ?? '成员'} · 基线 r{item.baseRevision}
                            </span>
                          </span>
                          <span className="st-row-action">查看 ›</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {pendingSubmissions.length > 4 && (
                    <div className="st-empty">还有 {pendingSubmissions.length - 4} 项</div>
                  )}
                  <div className="st-actions">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        close()
                        showPane?.('review')
                      }}
                    >
                      打开审批面板
                    </Button>
                  </div>
                </div>
              )}
            />
            <StatusPopover
              align="right"
              ariaLabel="文件锁"
              className="ide-optional"
              trigger={<>文件锁 {locks.length}</>}
              onClick={() => setLocksOpen(true)}
              popover={(close) => (
                <div className="st-pop">
                  <div className="st-pop-head">
                    <b>文件锁</b>
                    <span>{locks.length} 个生效</span>
                  </div>
                  {locks.length === 0 ? (
                    <div className="st-empty">当前没有生效的文件锁</div>
                  ) : (
                    <div className="st-list">
                      {locks.slice(0, 4).map((lock) => (
                        <div key={lock.id} className="st-row">
                          <span className="st-row-main">
                            <b>{lock.path}</b>
                            <span>
                              持锁 {authorNames.get(lock.holderId) ?? lock.holderId.slice(0, 8)} ·
                              到期 {formatTime(lock.expiresAt)}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {locks.length > 4 && <div className="st-empty">还有 {locks.length - 4} 个</div>}
                  <div className="st-actions">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        close()
                        setLocksOpen(true)
                      }}
                    >
                      管理文件锁
                    </Button>
                  </div>
                </div>
              )}
            />
            <StatusPopover
              align="right"
              ariaLabel="当前修订"
              trigger={
                <>
                  <GitBranch size={12} /> {viewRevision ? `main @ r${viewRev}` : '尚无修订'}
                </>
              }
              onClick={
                viewRevision
                  ? () => {
                      openCommitDetail(viewRev)
                    }
                  : undefined
              }
              popover={(close) => (
                <div className="st-pop">
                  <div className="st-pop-head">
                    <b>{viewRevision ? `当前修订 r${viewRev}` : '尚无修订'}</b>
                    <span>{historical ? '历史' : 'main'}</span>
                  </div>
                  {viewRevision ? (
                    <div className="st-revision">
                      <b>{viewRevision.message || '（无提交说明）'}</b>
                      <span>
                        {authorNames.get(viewRevision.authorId) ?? '成员'} ·{' '}
                        {formatTime(viewRevision.createdAt)}
                      </span>
                    </div>
                  ) : (
                    <div className="st-empty">上传资源并提交审批，合并后会生成首个修订。</div>
                  )}
                  <div className="st-actions">
                    {viewRevision && (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          close()
                          openCommitDetail(viewRev)
                        }}
                      >
                        查看提交详情
                      </Button>
                    )}
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        close()
                        showPane?.('history')
                      }}
                    >
                      打开历史面板
                    </Button>
                    {canWrite && !historical && (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          close()
                          setUploadOpen(true)
                        }}
                      >
                        上传并提交
                      </Button>
                    )}
                  </div>
                </div>
              )}
            />
          </>
        }
      />

      <AssetContextMenu
        open={!!selection.contextMenu}
        x={selection.contextMenu?.x ?? 0}
        y={selection.contextMenu?.y ?? 0}
        org={orgSlug}
        repo={repoSlug}
        entries={selectedEntries}
        primaryEntry={selectedEntry}
        mode="workspace"
        onOpen={() => {
          if (selectedEntry) openPreviewWindow(selectedEntry.path)
        }}
        onDetails={() => {
          if (selectedEntry) openPreview(selectedEntry.path)
        }}
        onLock={() => setLocksOpen(true)}
        onSelectAll={selection.selectAll}
        onClearSelection={selection.clearSelection}
        onClose={selection.closeContextMenu}
      />

      <AssetContextMenu
        open={!!folderMenu}
        x={folderMenu?.x ?? 0}
        y={folderMenu?.y ?? 0}
        org={orgSlug}
        repo={repoSlug}
        entries={[]}
        primaryEntry={null}
        folderPath={folderMenu?.path ?? null}
        mode="workspace"
        onOpen={() => {
          if (folderMenu) selectDir(folderMenu.path)
        }}
        onSelectAll={selection.selectAll}
        onClearSelection={selection.clearSelection}
        onClose={() => setFolderMenu(null)}
      />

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
          initialDir={uploadBaseDir}
          initialFiles={pendingUploadFiles}
          onInitialFilesUsed={consumePendingFiles}
          onCreated={handleSubmitted}
        />
      )}

      <Dialog
        open={!!reviewParam && !isReviewPage}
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
