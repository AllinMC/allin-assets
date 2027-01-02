import { DockPane } from '@/components/studio/workbench'
import { useQuery } from '@tanstack/react-query'
import {
  Archive,
  Boxes,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  GitBranch,
  Home,
  Inbox,
  LayoutGrid,
  Star,
} from 'lucide-react'
import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  api,
  type ChangeAction,
  type DiffEntry,
  type SubmissionChange,
  type TreeEntry,
} from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'
import { CATEGORY_KEYS, CATEGORY_META, categoryOf, parseCategory } from '@/lib/repo-explorer'
import { staging, useStagingState } from '@/lib/staging'
import { ReviewFileTree } from '@/components/repo/review-file-tree'
import { WorkspaceTree } from '@/components/repo/workspace-tree'

const EMPTY_ENTRIES: TreeEntry[] = []
const EMPTY_DIFF: DiffEntry[] = []
const EMPTY_TREE_ENTRIES: Array<{ path: string }> = []
const EMPTY_CHANGES: SubmissionChange[] = []
const EMPTY_STATUS_MAP = new Map<string, ChangeAction>()
const EMPTY_PATH_SET = new Set<string>()

type FavoriteKind = 'dir' | 'staging-dir' | 'category' | 'staging' | 'versions' | 'reviews'
type CategoryValue = 'all' | (typeof CATEGORY_KEYS)[number]

interface RepoFavorite {
  id: string
  kind: FavoriteKind
  value: string
  label: string
}

const DEFAULT_FAVORITES: RepoFavorite[] = [
  { id: 'staging:staging', kind: 'staging', value: 'staging', label: '暂存区' },
  { id: 'versions:versions', kind: 'versions', value: 'versions', label: '版本管理' },
]

type FavoriteDragPayload = { kind: FavoriteKind; value: string; label: string }

const FAVORITE_MIME = 'application/x-allin-favorite'
const FAVORITE_REORDER_MIME = 'application/x-allin-favorite-reorder'
const FAVORITE_KINDS: FavoriteKind[] = [
  'dir',
  'staging-dir',
  'category',
  'staging',
  'versions',
  'reviews',
]

function favoriteId(kind: FavoriteKind, value: string): string {
  return `${kind}:${value}`
}

function parentPathOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

function writeFavoriteDragData(dataTransfer: DataTransfer, payload: FavoriteDragPayload) {
  dataTransfer.setData(FAVORITE_MIME, JSON.stringify(payload))
}

function readFavoriteDragData(dataTransfer: DataTransfer): FavoriteDragPayload | null {
  try {
    const raw = dataTransfer.getData(FAVORITE_MIME)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<FavoriteDragPayload> | null
    if (
      !parsed ||
      typeof parsed.kind !== 'string' ||
      !FAVORITE_KINDS.includes(parsed.kind as FavoriteKind) ||
      typeof parsed.value !== 'string' ||
      typeof parsed.label !== 'string'
    ) {
      return null
    }
    return {
      kind: parsed.kind as FavoriteKind,
      value: parsed.value,
      label: parsed.label,
    }
  } catch {
    return null
  }
}

function readFavoriteReorderId(dataTransfer: DataTransfer): string | null {
  return dataTransfer.getData(FAVORITE_REORDER_MIME) || null
}

function hasFavoriteDragData(dataTransfer: DataTransfer): boolean {
  const types = dataTransfer.types ?? []
  return types.includes(FAVORITE_MIME) || types.includes(FAVORITE_REORDER_MIME)
}

function favoriteIcon(kind: FavoriteKind): ReactNode {
  if (kind === 'dir' || kind === 'staging-dir')
    return <FolderOpen size={14} className="win-ic folder" />
  if (kind === 'category') return <LayoutGrid size={14} className="win-ic" />
  if (kind === 'staging') return <Archive size={14} className="ws-fold-ic" />
  if (kind === 'reviews') return <Inbox size={14} className="win-ic" />
  return <GitBranch size={14} className="win-ic model" />
}

function SidebarNavRow({
  icon,
  label,
  meta,
  active,
  favorite,
  onOpen,
  onToggleFavorite,
  title,
  draggable,
  dragging,
  dropOver,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  icon: ReactNode
  label: string
  meta?: ReactNode
  active?: boolean
  favorite?: boolean
  onOpen: () => void
  onToggleFavorite?: () => void
  title?: string
  draggable?: boolean
  dragging?: boolean
  dropOver?: boolean
  onDragStart?: (event: DragEvent<HTMLButtonElement>) => void
  onDragEnd?: (event: DragEvent<HTMLButtonElement>) => void
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void
  onDragLeave?: (event: DragEvent<HTMLDivElement>) => void
  onDrop?: (event: DragEvent<HTMLDivElement>) => void
}) {
  return (
    <div
      className={cn(
        'ws-nav-line',
        draggable && 'draggable',
        dragging && 'dragging',
        dropOver && 'drop-over',
      )}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <button
        type="button"
        className={cn('win-nav-item ws-nav-item-main', active && 'sel')}
        onClick={onOpen}
        title={title ?? label}
        draggable={draggable}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        {icon}
        <span className="win-nav-label">{label}</span>
        {meta !== undefined && <span className="win-nav-meta">{meta}</span>}
      </button>
      {onToggleFavorite && (
        <button
          type="button"
          className={cn('ws-nav-star', favorite && 'on')}
          aria-label={favorite ? `取消收藏 ${label}` : `收藏 ${label}`}
          aria-pressed={!!favorite}
          title={favorite ? '取消收藏' : '收藏到快速访问'}
          onClick={(event) => {
            event.stopPropagation()
            onToggleFavorite()
          }}
        >
          <Star size={12} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  )
}

function SidebarSectionHeading({
  collapsed,
  onToggle,
  icon,
  label,
  meta,
  title,
}: {
  collapsed: boolean
  onToggle: () => void
  icon: ReactNode
  label: ReactNode
  meta?: ReactNode
  title?: string
}) {
  return (
    <button
      type="button"
      className="win-nav-heading ws-section-toggle"
      aria-expanded={!collapsed}
      onClick={onToggle}
      title={title ?? (collapsed ? '展开' : '收起')}
    >
      {icon}
      <span className="ws-section-title">{label}</span>
      {meta !== undefined && <span className="win-nav-heading-meta">{meta}</span>}
      <span className="ws-section-chev" aria-hidden="true">
        {collapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
      </span>
    </button>
  )
}

/**
 * 仓库资源管理器侧栏（Windows 资源管理器风格）：
 * 主页 + 快速访问收藏 + 此仓库导航（全部素材 / 暂存区 / 版本管理 / 审批）+ 分类 +
 * 目录树（审批页自动替换为当前审批单的变更列表）+ 收藏可拖拽排序，
 * 导航 / 分类 / 目录可拖入快速访问，分组支持展开收缩并本地持久化。
 */
export function RepoExplorerSidebar({ org, repo }: { org: string; repo: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const fileParam = searchParams.get('file')
  const dirParam =
    searchParams.get('dir') ||
    (fileParam
      ? fileParam.includes('/')
        ? fileParam.slice(0, fileParam.lastIndexOf('/'))
        : ''
      : '')
  const stagingDirParam = searchParams.get('dir') || ''
  const catParam = parseCategory(searchParams.get('cat'))
  const revParamRaw = searchParams.get('rev')
  const revParam = revParamRaw ? Number(revParamRaw) : undefined
  const commitParamRaw = searchParams.get('commit')
  const commitParam = commitParamRaw ? Number(commitParamRaw) : undefined
  const viewParam = searchParams.get('view')
  const isStagingPage = location.pathname.endsWith('/staging')
  const isWorkspacePage = location.pathname.endsWith('/assets')
  const reviewActive = isWorkspacePage && viewParam === 'review'
  const browseActive = isWorkspacePage && viewParam !== 'git' && viewParam !== 'review'
  const versionsActive = isWorkspacePage && viewParam === 'git'
  const reviewSubmissionId = searchParams.get('submission')
  const reviewFileParam = fileParam
  const reviewDirParam = dirParam

  const stagingState = useStagingState()
  const favoritesKey = `allin:repo-favorites:${org}/${repo}`
  const sectionsKey = `allin:repo-sidebar-sections:${org}/${repo}`
  const [favorites, setFavorites] = useState<RepoFavorite[]>(DEFAULT_FAVORITES)
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({})
  const [draggingFavoriteId, setDraggingFavoriteId] = useState<string | null>(null)
  const [favoriteDropActive, setFavoriteDropActive] = useState(false)
  const [dragOverFavoriteId, setDragOverFavoriteId] = useState<string | null>(null)

  // 每个仓库单独保存收藏夹（localStorage）
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(favoritesKey)
      if (raw === null) {
        setFavorites(DEFAULT_FAVORITES)
        return
      }
      const parsed = JSON.parse(raw) as unknown
      if (!Array.isArray(parsed)) {
        setFavorites(DEFAULT_FAVORITES)
        return
      }
      const valid = parsed.filter(
        (item): item is RepoFavorite =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as RepoFavorite).id === 'string' &&
          typeof (item as RepoFavorite).kind === 'string' &&
          typeof (item as RepoFavorite).value === 'string' &&
          typeof (item as RepoFavorite).label === 'string',
      )
      setFavorites(valid)
    } catch {
      setFavorites(DEFAULT_FAVORITES)
    }
  }, [favoritesKey])

  // 分组展开 / 收起状态按仓库保存（快速访问、此仓库、分类、目录树）
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(sectionsKey)
      if (!raw) {
        setCollapsedSections({})
        return
      }
      const parsed = JSON.parse(raw) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setCollapsedSections({})
        return
      }
      const next: Record<string, boolean> = {}
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof value === 'boolean') next[key] = value
      }
      setCollapsedSections(next)
    } catch {
      setCollapsedSections({})
    }
  }, [sectionsKey])

  // 每个仓库拥有独立暂存区
  useEffect(() => {
    staging.setScope(`${org}/${repo}`)
  }, [org, repo])

  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org, repo),
    enabled: !!org && !!repo,
  })
  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const revCandidate = revParam ?? commitParam
  const viewRev = revCandidate && revCandidate > 0 && revCandidate <= latest ? revCandidate : latest
  const repoName = repoQuery.data?.repo.name ?? repo

  const treeQuery = useQuery({
    queryKey: ['tree', org, repo, viewRev],
    queryFn: () => api.tree(org, repo, viewRev),
    enabled: !!org && !!repo && viewRev > 0,
  })
  const diffFrom = Math.max(viewRev - 1, 0)
  const diffQuery = useQuery({
    queryKey: ['diff', org, repo, diffFrom, viewRev],
    queryFn: () => api.diff(org, repo, diffFrom, viewRev),
    enabled: !!org && !!repo && viewRev > 0,
  })
  const locksQuery = useQuery({
    queryKey: ['locks', org, repo],
    queryFn: () => api.locks(org, repo),
    enabled: !!org && !!repo,
  })
  const submissionsQuery = useQuery({
    queryKey: ['submissions', org, repo],
    queryFn: () => api.submissions(org, repo),
    enabled: !!org && !!repo,
  })
  const reviewSubmissionQuery = useQuery({
    queryKey: ['submission', org, repo, reviewSubmissionId ?? ''],
    queryFn: () => api.submission(org, repo, reviewSubmissionId ?? ''),
    enabled: reviewActive && !!org && !!repo && !!reviewSubmissionId,
  })

  const entries = treeQuery.data?.entries ?? EMPTY_ENTRIES
  const diffEntries = diffQuery.data?.entries ?? EMPTY_DIFF
  const locks = locksQuery.data?.items ?? []
  const submissions = submissionsQuery.data?.items ?? []
  const reviewChanges = reviewSubmissionQuery.data?.changes ?? EMPTY_CHANGES
  const pendingReviewCount = submissions.filter((item) => item.status === 'in_review').length
  const statusByPath = useMemo(
    () => new Map(diffEntries.map((entry) => [entry.path, entry.action])),
    [diffEntries],
  )
  const lockedPaths = useMemo(() => new Set(locks.map((lock) => lock.path)), [locks])
  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryValue, number> = {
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

  const favoriteSet = useMemo(() => new Set(favorites.map((item) => item.id)), [favorites])
  const favoriteDirPaths = useMemo(
    () => new Set(favorites.filter((item) => item.kind === 'dir').map((item) => item.value)),
    [favorites],
  )
  const favoriteStagingDirPaths = useMemo(
    () =>
      new Set(favorites.filter((item) => item.kind === 'staging-dir').map((item) => item.value)),
    [favorites],
  )
  const activeStagingBatch =
    stagingState.batches.find((batch) => batch.id === stagingState.activeBatchId) ??
    stagingState.batches[0] ??
    null
  const stagingTreeEntries = useMemo(() => {
    if (!isStagingPage) return EMPTY_TREE_ENTRIES
    const seen = new Set<string>()
    const list: Array<{ path: string }> = []
    for (const row of activeStagingBatch?.rows ?? []) {
      const path = row.path.trim()
      if (!path || seen.has(path)) continue
      seen.add(path)
      list.push({ path })
    }
    return list
  }, [isStagingPage, activeStagingBatch?.rows])
  const sidebarTreeEntries = isStagingPage ? stagingTreeEntries : entries
  const sidebarStatusByPath = isStagingPage ? EMPTY_STATUS_MAP : statusByPath
  const sidebarLockedPaths = isStagingPage ? EMPTY_PATH_SET : lockedPaths
  const sidebarFavoritePaths = isStagingPage ? favoriteStagingDirPaths : favoriteDirPaths
  const stagedCount = stagingState.batches.reduce((sum, batch) => sum + batch.rows.length, 0)

  const updateParams = (patch: Record<string, string | number | null | undefined>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    setSearchParams(next)
  }

  /** 在工作台内切换保留历史修订等上下文；从暂存目录跳回工作台则重新构造查询参数 */
  const openWorkspace = (patch: Record<string, string | number | null | undefined>) => {
    if (isWorkspacePage) {
      updateParams(patch)
      return
    }
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries(patch)) {
      if (value !== null && value !== undefined && value !== '') next.set(key, String(value))
    }
    const query = next.toString()
    navigate(`/${org}/${repo}/assets${query ? `?${query}` : ''}`)
  }

  const openStaging = (dir = '') => {
    if (isStagingPage) {
      updateParams({ dir: dir || null })
      return
    }
    navigate(`/${org}/${repo}/staging${dir ? `?dir=${encodeURIComponent(dir)}` : ''}`)
  }

  const openAll = () =>
    openWorkspace({ cat: null, dir: null, file: null, view: null, submission: null })
  const openCategory = (cat: CategoryValue) =>
    openWorkspace({ cat, dir: null, file: null, view: null, submission: null })
  const openVersions = () =>
    openWorkspace({ view: 'git', dir: null, cat: null, file: null, submission: null })
  const openReviews = () =>
    openWorkspace({
      view: 'review',
      dir: null,
      cat: null,
      file: null,
      rev: null,
      commit: null,
      submission: null,
    })
  const selectReviewDir = (path: string) => {
    updateParams({
      view: 'review',
      submission: reviewSubmissionId,
      dir: path || null,
      file: null,
    })
  }
  const selectReviewFile = (path: string) => {
    updateParams({
      view: 'review',
      submission: reviewSubmissionId,
      dir: parentPathOf(path) || null,
      file: path,
    })
  }

  const persistFavorites = (next: RepoFavorite[]) => {
    setFavorites(next)
    try {
      window.localStorage.setItem(favoritesKey, JSON.stringify(next))
    } catch {
      // localStorage 不可用时仍保留当前会话内收藏
    }
  }

  const persistSections = (next: Record<string, boolean>) => {
    try {
      window.localStorage.setItem(sectionsKey, JSON.stringify(next))
    } catch {
      // localStorage 不可用时仅保留当前会话状态
    }
  }

  const setSectionCollapsed = (section: string, collapsed: boolean) => {
    setCollapsedSections((prev) => {
      if (!!prev[section] === collapsed) return prev
      const next = { ...prev, [section]: collapsed }
      persistSections(next)
      return next
    })
  }

  const toggleSection = (section: string) => {
    setSectionCollapsed(section, !collapsedSections[section])
  }

  const addFavorite = (input: FavoriteDragPayload, afterId?: string) => {
    setSectionCollapsed('favorites', false)
    const id = favoriteId(input.kind, input.value)
    if (favorites.some((item) => item.id === id)) return
    const item: RepoFavorite = { ...input, id }
    const next = [...favorites]
    const index = afterId ? next.findIndex((existing) => existing.id === afterId) : -1
    if (index >= 0) next.splice(index + 1, 0, item)
    else next.push(item)
    persistFavorites(next)
    toast.success(`已固定到快速访问：${input.label}`)
  }

  const toggleFavorite = (input: FavoriteDragPayload) => {
    const id = favoriteId(input.kind, input.value)
    if (favorites.some((item) => item.id === id)) {
      persistFavorites(favorites.filter((item) => item.id !== id))
    } else {
      addFavorite(input)
    }
  }

  const reorderFavorites = (dragId: string, targetId: string) => {
    if (dragId === targetId) return
    const from = favorites.findIndex((item) => item.id === dragId)
    const to = favorites.findIndex((item) => item.id === targetId)
    if (from < 0 || to < 0) return
    const next = [...favorites]
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.splice(to, 0, moved)
    persistFavorites(next)
  }

  const moveFavoriteToEnd = (dragId: string) => {
    const from = favorites.findIndex((item) => item.id === dragId)
    if (from < 0 || from === favorites.length - 1) return
    const next = [...favorites]
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.push(moved)
    persistFavorites(next)
  }

  const favoriteActive = (item: RepoFavorite): boolean => {
    if (item.kind === 'staging-dir') {
      return isStagingPage && stagingDirParam === item.value
    }
    if (item.kind === 'dir') {
      return browseActive && !catParam && dirParam === item.value
    }
    if (item.kind === 'category') return browseActive && catParam === item.value
    if (item.kind === 'staging') return isStagingPage
    if (item.kind === 'reviews') return reviewActive
    return versionsActive
  }

  const openFavorite = (item: RepoFavorite) => {
    if (item.kind === 'staging-dir') {
      if (isStagingPage) updateParams({ dir: item.value || null })
      else
        navigate(
          `/${org}/${repo}/staging${item.value ? `?dir=${encodeURIComponent(item.value)}` : ''}`,
        )
    } else if (item.kind === 'dir') {
      openWorkspace({ cat: null, dir: item.value || null, file: null, view: null })
    } else if (item.kind === 'category') {
      openCategory(item.value as CategoryValue)
    } else if (item.kind === 'staging') {
      openStaging()
    } else if (item.kind === 'reviews') {
      openReviews()
    } else {
      openVersions()
    }
  }

  const startFavoriteDrag = (event: DragEvent<HTMLButtonElement>, payload: FavoriteDragPayload) => {
    writeFavoriteDragData(event.dataTransfer, payload)
    event.dataTransfer.effectAllowed = 'copy'
  }

  const startFavoriteReorderDrag = (event: DragEvent<HTMLButtonElement>, item: RepoFavorite) => {
    writeFavoriteDragData(event.dataTransfer, {
      kind: item.kind,
      value: item.value,
      label: item.label,
    })
    event.dataTransfer.setData(FAVORITE_REORDER_MIME, item.id)
    event.dataTransfer.effectAllowed = 'copyMove'
    setDraggingFavoriteId(item.id)
  }

  const endFavoriteDrag = () => {
    setDraggingFavoriteId(null)
    setFavoriteDropActive(false)
    setDragOverFavoriteId(null)
  }

  const handleFavoritesDragOver = (event: DragEvent<HTMLElement>) => {
    if (!hasFavoriteDragData(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = event.dataTransfer.types.includes(FAVORITE_REORDER_MIME)
      ? 'move'
      : 'copy'
    setFavoriteDropActive(true)
  }

  const handleFavoritesDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setFavoriteDropActive(false)
      setDragOverFavoriteId(null)
    }
  }

  const handleFavoritesDrop = (event: DragEvent<HTMLElement>) => {
    if (!hasFavoriteDragData(event.dataTransfer)) return
    event.preventDefault()
    setFavoriteDropActive(false)
    setDragOverFavoriteId(null)
    const draggingId = readFavoriteReorderId(event.dataTransfer)
    if (draggingId) {
      moveFavoriteToEnd(draggingId)
    } else {
      const payload = readFavoriteDragData(event.dataTransfer)
      if (payload) addFavorite(payload)
    }
    setDraggingFavoriteId(null)
  }

  const handleFavoriteRowDragOver = (event: DragEvent<HTMLDivElement>, targetId: string) => {
    if (!hasFavoriteDragData(event.dataTransfer)) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = event.dataTransfer.types.includes(FAVORITE_REORDER_MIME)
      ? 'move'
      : 'copy'
    setDragOverFavoriteId(targetId)
  }

  const handleFavoriteRowDragLeave = (event: DragEvent<HTMLDivElement>, targetId: string) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setDragOverFavoriteId((current) => (current === targetId ? null : current))
  }

  const handleFavoriteRowDrop = (event: DragEvent<HTMLDivElement>, targetId: string) => {
    if (!hasFavoriteDragData(event.dataTransfer)) return
    event.preventDefault()
    event.stopPropagation()
    setFavoriteDropActive(false)
    setDragOverFavoriteId(null)
    const draggingId = readFavoriteReorderId(event.dataTransfer)
    if (draggingId) {
      reorderFavorites(draggingId, targetId)
    } else {
      const payload = readFavoriteDragData(event.dataTransfer)
      if (payload) addFavorite(payload, targetId)
    }
    setDraggingFavoriteId(null)
  }

  const selectSidebarDir = (path: string) => {
    if (isStagingPage) {
      updateParams({ dir: path || null })
      return
    }
    openWorkspace({ cat: null, dir: path || null, file: null, view: null })
  }

  const toggleTreeFavorite = (path: string, label: string) => {
    if (isStagingPage) {
      toggleFavorite({ kind: 'staging-dir', value: path, label: path ? label : '全部暂存素材' })
    } else {
      toggleFavorite({ kind: 'dir', value: path, label: path ? label : '全部素材' })
    }
  }

  const startTreeFavoriteDrag = (
    event: DragEvent<HTMLButtonElement>,
    path: string,
    label: string,
  ) => {
    startFavoriteDrag(
      event,
      isStagingPage
        ? { kind: 'staging-dir', value: path, label: path ? label : '全部暂存素材' }
        : { kind: 'dir', value: path, label: path ? label : '全部素材' },
    )
  }

  const allActive = browseActive && !catParam && !dirParam
  const favoritesCollapsed = !!collapsedSections.favorites
  const repoSectionCollapsed = !!collapsedSections.repo
  const categoriesCollapsed = !!collapsedSections.categories
  const treeCollapsed = !!collapsedSections.tree
  const reviewTreeCollapsed = !!collapsedSections['review-tree']

  return (
    <>
      <DockPane id="tree" title="目录">
        <div className="ds-side-scroll ws-ds-nav">
          <nav className="win-nav ws-sidebar-nav" aria-label="目录导航">
            <div className="wb-shortcuts">
              <button type="button" onClick={() => navigate('/' + org + '/' + repo)}>
                <Home size={14} />
                仓库首页
              </button>
              <button
                type="button"
                onClick={() => navigate('/' + org + '/' + repo + '?tab=releases')}
              >
                <Boxes size={14} />
                资源发行
              </button>
            </div>
            <section className="win-nav-group" aria-label="此仓库导航">
              <SidebarSectionHeading
                collapsed={repoSectionCollapsed}
                onToggle={() => toggleSection('repo')}
                icon={<Boxes size={12} />}
                label="此仓库"
                meta={repoName}
                title="点击展开 / 收起此仓库导航"
              />
              {!repoSectionCollapsed && (
                <>
                  <SidebarNavRow
                    icon={<FolderOpen size={14} className="win-ic folder" />}
                    label="全部素材"
                    meta={entries.length}
                    active={allActive}
                    favorite={favoriteSet.has(favoriteId('dir', ''))}
                    onOpen={openAll}
                    onToggleFavorite={() =>
                      toggleFavorite({ kind: 'dir', value: '', label: '全部素材' })
                    }
                    draggable
                    onDragStart={(event) =>
                      startFavoriteDrag(event, { kind: 'dir', value: '', label: '全部素材' })
                    }
                  />
                  <SidebarNavRow
                    icon={<Archive size={14} className="ws-fold-ic" />}
                    label="暂存区"
                    meta={`${stagedCount} 项`}
                    active={isStagingPage}
                    favorite={favoriteSet.has(favoriteId('staging', 'staging'))}
                    onOpen={() => openStaging()}
                    onToggleFavorite={() =>
                      toggleFavorite({ kind: 'staging', value: 'staging', label: '暂存区' })
                    }
                    draggable
                    onDragStart={(event) =>
                      startFavoriteDrag(event, {
                        kind: 'staging',
                        value: 'staging',
                        label: '暂存区',
                      })
                    }
                  />
                  <SidebarNavRow
                    icon={<GitBranch size={14} className="win-ic model" />}
                    label="版本管理"
                    meta={`r${latest}`}
                    active={versionsActive}
                    favorite={favoriteSet.has(favoriteId('versions', 'versions'))}
                    onOpen={openVersions}
                    onToggleFavorite={() =>
                      toggleFavorite({ kind: 'versions', value: 'versions', label: '版本管理' })
                    }
                    draggable
                    onDragStart={(event) =>
                      startFavoriteDrag(event, {
                        kind: 'versions',
                        value: 'versions',
                        label: '版本管理',
                      })
                    }
                  />
                  <SidebarNavRow
                    icon={<Inbox size={14} className="win-ic" />}
                    label="审批"
                    meta={`${pendingReviewCount} 待审`}
                    active={reviewActive}
                    favorite={favoriteSet.has(favoriteId('reviews', 'reviews'))}
                    onOpen={openReviews}
                    onToggleFavorite={() =>
                      toggleFavorite({ kind: 'reviews', value: 'reviews', label: '审批' })
                    }
                    draggable
                    onDragStart={(event) =>
                      startFavoriteDrag(event, {
                        kind: 'reviews',
                        value: 'reviews',
                        label: '审批',
                      })
                    }
                  />
                </>
              )}
            </section>

            {reviewActive ? (
              <section className="win-nav-group" aria-label="变更列表导航">
                <SidebarSectionHeading
                  collapsed={reviewTreeCollapsed}
                  onToggle={() => toggleSection('review-tree')}
                  icon={<FolderOpen size={12} />}
                  label="变更列表"
                  meta={reviewChanges.length}
                  title="点击展开 / 收起变更列表导航"
                />
                {!reviewTreeCollapsed && (
                  <>
                    <ReviewFileTree
                      key={reviewSubmissionId ?? 'none'}
                      changes={reviewChanges}
                      selectedPath={reviewFileParam}
                      selectedDir={reviewDirParam}
                      onSelectFile={selectReviewFile}
                      onSelectDir={selectReviewDir}
                      emptyText={
                        !reviewSubmissionId
                          ? '请选择审批单查看变更列表'
                          : reviewSubmissionQuery.isLoading
                            ? '正在加载变更列表…'
                            : '当前审批单没有变更文件'
                      }
                    />
                    <div className="ws-nav-hint">
                      变更列表随当前审批单的变更路径生成；点击文件可在右侧预览，支持全部展开 /
                      全部收缩。
                    </div>
                  </>
                )}
              </section>
            ) : (
              <section className="win-nav-group" aria-label="目录树导航">
                <SidebarSectionHeading
                  collapsed={treeCollapsed}
                  onToggle={() => toggleSection('tree')}
                  icon={<FolderOpen size={12} />}
                  label={isStagingPage ? '暂存目录' : '目录'}
                  meta={sidebarTreeEntries.length}
                  title="点击展开 / 收起目录树导航"
                />
                {!treeCollapsed && (
                  <>
                    <WorkspaceTree
                      entries={sidebarTreeEntries}
                      rootLabel={isStagingPage ? '全部暂存素材' : undefined}
                      selectedDir={
                        isStagingPage
                          ? stagingDirParam
                          : browseActive && !catParam
                            ? dirParam
                            : null
                      }
                      statusByPath={sidebarStatusByPath}
                      lockedPaths={sidebarLockedPaths}
                      favoritePaths={sidebarFavoritePaths}
                      onSelectDir={selectSidebarDir}
                      onToggleFavorite={toggleTreeFavorite}
                      onFavoriteDragStart={startTreeFavoriteDrag}
                      emptyText={isStagingPage ? '当前修改列表还没有暂存素材' : undefined}
                    />
                    <div className="ws-nav-hint">
                      {isStagingPage
                        ? '暂存目录随当前修改列表的目标路径生成；拖拽目录到快速访问可固定。'
                        : '拖拽导航或目录到快速访问固定；收藏可拖拽排序，折叠状态按仓库保存在本地。'}
                    </div>
                  </>
                )}
              </section>
            )}
          </nav>
        </div>
      </DockPane>
      <DockPane id="categories" title="分类">
        <div className="ds-side-scroll ws-ds-nav">
          <nav className="win-nav ws-sidebar-nav" aria-label="分类导航">
            {' '}
            <section className="win-nav-group" aria-label="素材分类">
              <SidebarSectionHeading
                collapsed={categoriesCollapsed}
                onToggle={() => toggleSection('categories')}
                icon={<LayoutGrid size={12} />}
                label="分类"
                meta={categoryCounts.all}
                title="点击展开 / 收起分类导航"
              />
              {!categoriesCollapsed && (
                <>
                  <SidebarNavRow
                    icon={<LayoutGrid size={14} className="win-ic" />}
                    label="全部分类"
                    meta={categoryCounts.all}
                    active={browseActive && catParam === 'all'}
                    favorite={favoriteSet.has(favoriteId('category', 'all'))}
                    onOpen={() => openCategory('all')}
                    onToggleFavorite={() =>
                      toggleFavorite({ kind: 'category', value: 'all', label: '全部分类' })
                    }
                    draggable
                    onDragStart={(event) =>
                      startFavoriteDrag(event, {
                        kind: 'category',
                        value: 'all',
                        label: '全部分类',
                      })
                    }
                  />
                  {CATEGORY_KEYS.filter((key) => categoryCounts[key] > 0).map((key) => (
                    <SidebarNavRow
                      key={key}
                      icon={
                        <span
                          className="ws-cat-dot"
                          style={{ background: CATEGORY_META[key].color }}
                          aria-hidden="true"
                        />
                      }
                      label={CATEGORY_META[key].label}
                      meta={categoryCounts[key]}
                      active={browseActive && catParam === key}
                      favorite={favoriteSet.has(favoriteId('category', key))}
                      onOpen={() => openCategory(key)}
                      onToggleFavorite={() =>
                        toggleFavorite({
                          kind: 'category',
                          value: key,
                          label: CATEGORY_META[key].label,
                        })
                      }
                      draggable
                      onDragStart={(event) =>
                        startFavoriteDrag(event, {
                          kind: 'category',
                          value: key,
                          label: CATEGORY_META[key].label,
                        })
                      }
                    />
                  ))}
                </>
              )}
            </section>
          </nav>
        </div>
      </DockPane>
      <DockPane id="favorites" title="收藏">
        <div className="ds-side-scroll ws-ds-nav">
          <nav className="win-nav ws-sidebar-nav" aria-label="收藏导航">
            {' '}
            <section
              className={cn('win-nav-group', 'ws-fav-section', favoriteDropActive && 'drag-over')}
              aria-label="快速访问收藏"
              onDragOver={handleFavoritesDragOver}
              onDragLeave={handleFavoritesDragLeave}
              onDrop={handleFavoritesDrop}
            >
              <SidebarSectionHeading
                collapsed={favoritesCollapsed}
                onToggle={() => toggleSection('favorites')}
                icon={<Star size={12} />}
                label="快速访问 · 收藏"
                meta={favorites.length}
                title="点击展开 / 收起；拖拽收藏可排序，把导航或目录拖到这里可固定"
              />
              {!favoritesCollapsed &&
                (favorites.length === 0 ? (
                  <div className="ws-fav-empty">暂无收藏 · 点击 ☆ 或拖拽导航 / 目录到这里固定</div>
                ) : (
                  favorites.map((item) => (
                    <SidebarNavRow
                      key={item.id}
                      icon={favoriteIcon(item.kind)}
                      label={item.label}
                      title={`${item.kind === 'dir' ? `/${item.value}` : item.label} · 拖拽可排序`}
                      active={favoriteActive(item)}
                      favorite
                      draggable
                      dragging={draggingFavoriteId === item.id}
                      dropOver={dragOverFavoriteId === item.id}
                      onOpen={() => openFavorite(item)}
                      onToggleFavorite={() =>
                        toggleFavorite({ kind: item.kind, value: item.value, label: item.label })
                      }
                      onDragStart={(event) => startFavoriteReorderDrag(event, item)}
                      onDragEnd={endFavoriteDrag}
                      onDragOver={(event) => handleFavoriteRowDragOver(event, item.id)}
                      onDragLeave={(event) => handleFavoriteRowDragLeave(event, item.id)}
                      onDrop={(event) => handleFavoriteRowDrop(event, item.id)}
                    />
                  ))
                ))}
            </section>
          </nav>
        </div>
      </DockPane>
    </>
  )
}
