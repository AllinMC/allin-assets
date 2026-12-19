import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ExternalLink,
  FolderOpen,
  GitMerge,
  Inbox,
  Info,
  LayoutGrid,
  List,
  PanelRight,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  X,
} from 'lucide-react'
import { useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  api,
  type SubmissionChange,
  type SubmissionDetail,
  type TreeEntry,
} from '@allin-assets/api-client'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SearchField,
  Textarea,
  ToolWindow,
  cn,
} from '@allin-assets/ui'
import { FilePreview } from '@/components/repo/file-preview'
import { FileTypeIcon } from '@/components/repo/file-type-icon'
import {
  PreviewWindowsDock,
  PreviewWindowsLayer,
  usePreviewWindows,
} from '@/components/repo/preview-windows'
import { RepoDetailPanel, type RepoDetailInfoItem } from '@/components/repo/repo-detail-panel'
import { ResizableDetailDock } from '@/components/repo/repo-detail-dock'
import { ACTION_META, fileTypeLabel, formatBytes, formatTime, STATUS_META } from '@/lib/format'

function basenameOf(path: string): string {
  return path.split('/').pop() ?? path
}

function dirnameOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

interface ReviewFolderListing {
  path: string
  name: string
  fileCount: number
  add: number
  modify: number
  delete: number
}

interface ReviewChangeItem {
  change: SubmissionChange
  baseEntry: TreeEntry | null
  previewEntry: TreeEntry | null
  size: number | null
}

type ReviewSortKey = 'name' | 'location' | 'type' | 'action' | 'size'

/** 按仓库路径把审批单变更拆成目录浏览结构，与暂存区目录视图保持一致 */
function buildReviewListing(
  items: ReviewChangeItem[],
  dir: string,
): { folders: ReviewFolderListing[]; files: ReviewChangeItem[] } {
  const prefix = dir ? `${dir}/` : ''
  const folderMap = new Map<string, ReviewFolderListing>()
  const files: ReviewChangeItem[] = []

  for (const item of items) {
    const path = item.change.path.trim()
    if (!path) continue
    if (dir && !path.startsWith(prefix)) continue
    const rest = dir ? path.slice(prefix.length) : path
    if (!rest) continue
    const slash = rest.indexOf('/')
    if (slash === -1) {
      files.push(item)
      continue
    }
    const name = rest.slice(0, slash)
    const folderPath = dir ? `${dir}/${name}` : name
    let folder = folderMap.get(folderPath)
    if (!folder) {
      folder = { path: folderPath, name, fileCount: 0, add: 0, modify: 0, delete: 0 }
      folderMap.set(folderPath, folder)
    }
    folder.fileCount += 1
    folder[item.change.action] += 1
  }

  return {
    folders: [...folderMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    files: files.sort((a, b) => a.change.path.localeCompare(b.change.path)),
  }
}

/** 审批单详情视图：目录式浏览变更文件，右侧预览内容并完成评审 / 合并 */
export function RepoReviewView({
  org,
  repo,
  detail,
  canReview,
  memberNames,
  filePath,
  dirPath,
  onLocationChange,
  onRefresh,
}: {
  org: string
  repo: string
  detail: SubmissionDetail
  canReview: boolean
  memberNames: Map<string, string>
  filePath?: string | null
  dirPath?: string | null
  onLocationChange?: (dir: string, file: string | null) => void
  onRefresh?: () => void
}) {
  const queryClient = useQueryClient()
  const previewWindows = usePreviewWindows()
  const [comment, setComment] = useState('')
  const [localDir, setLocalDir] = useState('')
  const [localFile, setLocalFile] = useState<string | null>(
    () => detail.changes.find((change) => !change.path.includes('/'))?.path ?? null,
  )
  const controlledLocation = onLocationChange !== undefined
  const currentDir = controlledLocation ? (dirPath ?? '') : localDir
  const selectedPath = controlledLocation ? (filePath ?? null) : localFile
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list')
  const [detailsOpen, setDetailsOpen] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortKey, setSortKey] = useState<ReviewSortKey>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [reviewVerdict, setReviewVerdict] = useState<'approve' | 'reject' | null>(null)
  const { submission, changes, reviews } = detail
  const status = submission.status
  const authorName = memberNames.get(submission.authorId) ?? submission.authorId.slice(0, 8)

  const baseRevision = submission.baseRevision
  const baseTreeQuery = useQuery({
    queryKey: ['tree', org, repo, baseRevision],
    queryFn: () => api.tree(org, repo, baseRevision),
    enabled: baseRevision > 0,
  })
  const baseByPath = useMemo(
    () => new Map((baseTreeQuery.data?.entries ?? []).map((entry) => [entry.path, entry])),
    [baseTreeQuery.data],
  )

  const objectRefs = useMemo(() => {
    const seen = new Set<string>()
    const refs: { sha256: string; size: number }[] = []
    for (const change of changes) {
      if (change.action === 'delete' || !change.sha256 || seen.has(change.sha256)) continue
      seen.add(change.sha256)
      refs.push({ sha256: change.sha256, size: 0 })
    }
    return refs
  }, [changes])
  const objectsQuery = useQuery({
    queryKey: ['review-objects', org, repo, objectRefs.map((ref) => ref.sha256).join(',')],
    queryFn: () => api.objectsBatch(org, repo, { operation: 'download', objects: objectRefs }),
    enabled: objectRefs.length > 0,
  })
  const objectSizeBySha = useMemo(() => {
    const sizes = new Map<string, number>()
    for (const item of objectsQuery.data?.objects ?? []) {
      if (!item.error) sizes.set(item.sha256, item.size)
    }
    return sizes
  }, [objectsQuery.data])

  const items = useMemo<ReviewChangeItem[]>(
    () =>
      changes.map((change) => {
        const baseEntry = baseByPath.get(change.path) ?? null
        const sha = change.action === 'delete' ? baseEntry?.sha256 : change.sha256
        const size =
          change.action === 'delete'
            ? (baseEntry?.size ?? null)
            : sha
              ? (objectSizeBySha.get(sha) ?? baseEntry?.size ?? null)
              : (baseEntry?.size ?? null)
        const previewEntry: TreeEntry | null = sha
          ? {
              path: change.path,
              kind: 'file',
              sha256: sha,
              size: size ?? baseEntry?.size ?? 0,
            }
          : null
        return { change, baseEntry, previewEntry, size }
      }),
    [changes, baseByPath, objectSizeBySha],
  )

  const listing = useMemo(() => buildReviewListing(items, currentDir), [items, currentDir])
  const visibleListing = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    const folders = listing.folders.filter(
      (folder) =>
        !keyword ||
        folder.name.toLowerCase().includes(keyword) ||
        folder.path.toLowerCase().includes(keyword),
    )
    const files = listing.files.filter(
      (item) =>
        !keyword ||
        item.change.path.toLowerCase().includes(keyword) ||
        basenameOf(item.change.path).toLowerCase().includes(keyword),
    )
    const direction = sortDir === 'asc' ? 1 : -1
    const fileSortValue = (item: ReviewChangeItem): string | number => {
      switch (sortKey) {
        case 'location':
          return dirnameOf(item.change.path)
        case 'type':
          return fileTypeLabel(item.change.path)
        case 'action':
          return item.change.action
        case 'size':
          return item.size ?? -1
        default:
          return basenameOf(item.change.path)
      }
    }
    const sortedFiles = [...files].sort((a, b) => {
      const left = fileSortValue(a)
      const right = fileSortValue(b)
      if (typeof left === 'number' && typeof right === 'number') {
        return (left - right) * direction
      }
      return String(left).localeCompare(String(right), 'zh-CN') * direction
    })
    const sortedFolders = [...folders].sort(
      (a, b) => a.name.localeCompare(b.name, 'zh-CN') * direction,
    )
    return { folders: sortedFolders, files: sortedFiles }
  }, [listing, searchQuery, sortDir, sortKey])
  const visibleSize = visibleListing.files.reduce((sum, item) => sum + (item.size ?? 0), 0)
  const itemsByPath = useMemo(() => new Map(items.map((item) => [item.change.path, item])), [items])
  const selectedItem = selectedPath ? (itemsByPath.get(selectedPath) ?? null) : null
  const dirSegments = currentDir ? currentDir.split('/').filter(Boolean) : []
  const counts = useMemo(() => {
    const result = { add: 0, modify: 0, delete: 0 }
    for (const change of changes) result[change.action] += 1
    return result
  }, [changes])

  const selectLocation = (dir: string, file: string | null) => {
    if (onLocationChange) {
      onLocationChange(dir, file)
      return
    }
    setLocalDir(dir)
    setLocalFile(file)
  }

  const selectFile = (path: string | null) => selectLocation(currentDir, path)

  const openDir = (path: string) => {
    const firstFile = items.find((item) => dirnameOf(item.change.path) === path)
    selectLocation(path, firstFile?.change.path ?? null)
  }

  const openPreviewWindow = (item: ReviewChangeItem) => {
    if (!item.previewEntry) return
    previewWindows.openWindow({
      id: `review:${submission.id}:${item.change.path}`,
      path: item.change.path,
      title: basenameOf(item.change.path),
      preview: <FilePreview org={org} repo={repo} entry={item.previewEntry} />,
    })
  }

  const handleSort = (key: ReviewSortKey) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortKey(key)
    setSortDir('asc')
  }

  const handleItemKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, item: ReviewChangeItem) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      selectFile(item.change.path)
    } else if (event.key === ' ') {
      event.preventDefault()
      openPreviewWindow(item)
    }
  }

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['submissions', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['submission', org, repo, submission.id] }),
      queryClient.invalidateQueries({ queryKey: ['org', org] }),
      queryClient.invalidateQueries({ queryKey: ['repos', org] }),
      queryClient.invalidateQueries({ queryKey: ['repo', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['commits', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['tree', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['diff', org, repo] }),
    ])
  }

  const review = useMutation({
    mutationFn: (verdict: 'approve' | 'reject') =>
      api.review(org, repo, submission.id, {
        verdict,
        comment: comment.trim() || undefined,
      }),
    onSuccess: async (data) => {
      toast.success(
        data.submission.status === 'approved' ? '已通过审批单，请继续合并到主线' : '已拒绝审批单',
      )
      setComment('')
      setReviewVerdict(null)
      await invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const merge = useMutation({
    mutationFn: () => api.merge(org, repo, submission.id),
    onSuccess: async (data) => {
      toast.success(`已合并为 r${data.revision.number}，文件已进入主线`)
      await invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const pending = review.isPending || merge.isPending
  const selectedInfo: RepoDetailInfoItem[] = selectedItem
    ? [
        { label: '类型', value: fileTypeLabel(selectedItem.change.path) },
        ...(selectedItem.size !== null
          ? [{ label: '大小', value: formatBytes(selectedItem.size) }]
          : []),
        {
          label: '提交动作',
          value: (
            <Badge variant="outline" className={ACTION_META[selectedItem.change.action].className}>
              {ACTION_META[selectedItem.change.action].label}
            </Badge>
          ),
        },
        {
          label: '位置',
          value: dirnameOf(selectedItem.change.path) || '仓库根目录',
        },
        { label: '修订', value: `基线 r${submission.baseRevision}` },
        {
          label: '状态',
          value: (
            <Badge variant="outline" className={STATUS_META[status].className}>
              {STATUS_META[status].label}
            </Badge>
          ),
        },
        ...(selectedItem.previewEntry
          ? [
              {
                label: 'SHA-256',
                value: `${selectedItem.previewEntry.sha256.slice(0, 16)}…`,
              },
            ]
          : []),
      ]
    : []

  return (
    <div className="ws-review-view">
      <div className="staging-workspace ws-review-browser">
        <div className="staging-workspace-main ws-review-browser-main">
          <div className="ws-dir-tabs-bar ws-review-tabs">
            <div className="ws-dir-tabs-scroll" role="tablist" aria-label="审批变更页签">
              <div className="ws-dir-tab on">
                <button
                  type="button"
                  role="tab"
                  aria-selected="true"
                  className="ws-dir-tab-main"
                  title={`${submission.title} · ${STATUS_META[status].label} · #${submission.id}`}
                >
                  <Inbox size={13} />
                  <span className="ws-review-tab-title">{submission.title || '审批单'}</span>
                  <Badge variant="outline" className={STATUS_META[status].className}>
                    {STATUS_META[status].label}
                  </Badge>
                </button>
              </div>
            </div>
            <div className="ws-dir-tabs-actions">
              <span className="ws-review-tab-id">#{submission.id.slice(0, 10)}</span>
            </div>
          </div>

          <div className="ws-topbar staging-topbar ws-review-topbar">
            <div className="win-nav-btns">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={!currentDir}
                onClick={() => openDir(dirnameOf(currentDir))}
                aria-label="上一级目录"
                title="上一级目录"
              >
                <ArrowUp size={14} />
              </Button>
            </div>
            <div className="win-address ws-address ws-review-address">
              <div className="ws-address-display">
                <div className="ide-crumbs win-crumbs">
                  <button
                    type="button"
                    className={cn('win-crumb', !currentDir && 'ws-crumb-current')}
                    onClick={() => openDir('')}
                  >
                    变更目录
                  </button>
                  {dirSegments.map((segment, index) => {
                    const partial = dirSegments.slice(0, index + 1).join('/')
                    const last = index === dirSegments.length - 1
                    return (
                      <span key={partial} style={{ display: 'contents' }}>
                        <span className="csep">›</span>
                        <button
                          type="button"
                          className={cn('win-crumb', last && 'ws-crumb-current')}
                          onClick={() => openDir(partial)}
                        >
                          {segment}
                        </button>
                      </span>
                    )
                  })}
                </div>
              </div>
            </div>
            <span className="ide-grow" />
            {onRefresh && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onRefresh}
                aria-label="刷新审批单"
                title="刷新审批单"
              >
                <RefreshCw size={14} />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setDetailsOpen((open) => !open)}
              aria-label={detailsOpen ? '收起预览面板' : '展开预览面板'}
              aria-pressed={detailsOpen}
              title={detailsOpen ? '收起预览面板' : '展开预览面板'}
            >
              {detailsOpen ? <PanelRightClose size={15} /> : <PanelRight size={15} />}
            </Button>
            {canReview && status === 'in_review' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => setReviewVerdict('reject')}
                >
                  <X size={12} /> 拒绝
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={pending}
                  onClick={() => setReviewVerdict('approve')}
                >
                  <Check size={12} /> 通过
                </Button>
              </>
            )}
            {status === 'approved' && canReview && (
              <Button type="button" size="sm" disabled={pending} onClick={() => merge.mutate()}>
                <GitMerge size={12} /> 合并到主线
              </Button>
            )}
            {status === 'merged' && (
              <Button asChild size="sm" variant="outline">
                <Link to={`/${org}/${repo}/assets`}>打开全部素材</Link>
              </Button>
            )}
          </div>

          <div className="ws-subbar staging-subbar ws-review-subbar">
            <SearchField
              className="ws-search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="搜索变更文件…"
              aria-label="搜索变更文件"
            />
            <div className="ws-review-summary">
              <span className="ws-change-stat add">
                <i /> 新增 {counts.add}
              </span>
              <span className="ws-change-stat modify">
                <i /> 修改 {counts.modify}
              </span>
              <span className="ws-change-stat delete">
                <i /> 删除 {counts.delete}
              </span>
            </div>
            <span className="staging-total">
              {visibleListing.folders.length} 个文件夹 · {visibleListing.files.length} 项 ·{' '}
              {formatBytes(visibleSize)}
            </span>
            <span className="ide-grow" />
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
                  onValueChange={(value) => setSortKey(value as ReviewSortKey)}
                >
                  <DropdownMenuRadioItem value="name">名称</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="location">位置</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="type">类型</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="action">操作</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="size">大小</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>排序方向</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={sortDir}
                  onValueChange={(value) => setSortDir(value as 'asc' | 'desc')}
                >
                  <DropdownMenuRadioItem value="asc">升序</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="desc">降序</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="ws-view-toggle" role="group" aria-label="审批变更视图切换">
              <button
                type="button"
                className={cn(viewMode === 'grid' && 'on')}
                aria-label="大图标视图"
                aria-pressed={viewMode === 'grid'}
                title="大图标视图"
                onClick={() => setViewMode('grid')}
              >
                <LayoutGrid size={13} />
              </button>
              <button
                type="button"
                className={cn(viewMode === 'list' && 'on')}
                aria-label="列表视图"
                aria-pressed={viewMode === 'list'}
                title="列表视图"
                onClick={() => setViewMode('list')}
              >
                <List size={13} />
              </button>
            </div>
          </div>

          <div className="staging-explorer-content ws-review-dir-content">
            {items.length === 0 ? (
              <div className="staging-empty staging-page-empty">
                <FolderOpen size={24} />
                <b>该审批单没有变更文件</b>
                <span>等待提交人补充变更内容。</span>
              </div>
            ) : visibleListing.folders.length === 0 && visibleListing.files.length === 0 ? (
              <div className="staging-empty staging-page-empty">
                <FolderOpen size={24} />
                <b>{searchQuery.trim() ? '没有匹配的变更文件' : '当前变更目录为空'}</b>
                <span>
                  {searchQuery.trim()
                    ? '尝试修改搜索关键词。'
                    : '这个目录下没有变更文件，请返回变更目录根目录。'}
                </span>
                {searchQuery.trim() ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchQuery('')}
                  >
                    清除搜索
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="sm" onClick={() => openDir('')}>
                    返回变更目录根目录
                  </Button>
                )}
              </div>
            ) : viewMode === 'grid' ? (
              <div
                className="staging-card-grid ws-review-card-grid"
                role="listbox"
                aria-label="审批变更目录"
              >
                {visibleListing.folders.map((folder) => (
                  <button
                    key={`folder:${folder.path}`}
                    type="button"
                    className="staging-folder-card"
                    onClick={() => openDir(folder.path)}
                    title={folder.path}
                    aria-label={`进入变更目录 ${folder.path}`}
                  >
                    <div className="staging-card-thumb staging-card-folder">
                      <FolderOpen size={34} />
                    </div>
                    <div className="staging-card-name">{folder.name}</div>
                    <div className="staging-card-meta">{folder.fileCount} 项变更</div>
                  </button>
                ))}
                {visibleListing.files.map((item) => {
                  const active = item.change.path === selectedPath
                  const meta = ACTION_META[item.change.action]
                  return (
                    <div
                      key={item.change.path}
                      role="option"
                      aria-selected={active}
                      tabIndex={0}
                      className={cn('staging-file-card', active && 'active')}
                      onClick={() => selectFile(item.change.path)}
                      onDoubleClick={(event) => {
                        event.preventDefault()
                        openPreviewWindow(item)
                      }}
                      onKeyDown={(event) => handleItemKeyDown(event, item)}
                      title={`${item.change.path}\n${meta.label}${item.size !== null ? ` · ${formatBytes(item.size)}` : ''}`}
                    >
                      <div className="staging-card-thumb">
                        <FileTypeIcon path={item.change.path} size={42} />
                      </div>
                      <div className="staging-card-name">{basenameOf(item.change.path)}</div>
                      <div className="staging-card-meta">
                        <Badge variant="outline" className={meta.className}>
                          {meta.letter}
                        </Badge>
                        <span>
                          {meta.label}
                          {item.size !== null ? ` · ${formatBytes(item.size)}` : ''}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="win-table-wrap">
                <div className="win-table ws-review-table" role="table" aria-label="审批变更列表">
                  <div className="win-thead">
                    <button
                      type="button"
                      className="win-th win-col-name"
                      onClick={() => handleSort('name')}
                      aria-label="按名称排序"
                    >
                      <span>名称</span>
                      {sortKey === 'name' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp size={11} className="win-sort-ic" />
                        ) : (
                          <ArrowDown size={11} className="win-sort-ic" />
                        ))}
                    </button>
                    <button
                      type="button"
                      className="win-th win-col-location"
                      onClick={() => handleSort('location')}
                      aria-label="按位置排序"
                    >
                      <span>位置</span>
                      {sortKey === 'location' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp size={11} className="win-sort-ic" />
                        ) : (
                          <ArrowDown size={11} className="win-sort-ic" />
                        ))}
                    </button>
                    <button
                      type="button"
                      className="win-th win-col-type"
                      onClick={() => handleSort('type')}
                      aria-label="按类型排序"
                    >
                      <span>类型</span>
                      {sortKey === 'type' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp size={11} className="win-sort-ic" />
                        ) : (
                          <ArrowDown size={11} className="win-sort-ic" />
                        ))}
                    </button>
                    <button
                      type="button"
                      className="win-th win-col-action"
                      onClick={() => handleSort('action')}
                      aria-label="按操作排序"
                    >
                      <span>操作</span>
                      {sortKey === 'action' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp size={11} className="win-sort-ic" />
                        ) : (
                          <ArrowDown size={11} className="win-sort-ic" />
                        ))}
                    </button>
                    <button
                      type="button"
                      className="win-th win-col-size"
                      onClick={() => handleSort('size')}
                      aria-label="按大小排序"
                    >
                      <span>大小</span>
                      {sortKey === 'size' &&
                        (sortDir === 'asc' ? (
                          <ArrowUp size={11} className="win-sort-ic" />
                        ) : (
                          <ArrowDown size={11} className="win-sort-ic" />
                        ))}
                    </button>
                  </div>
                  <div className="win-tbody" role="listbox" aria-label="审批变更目录列表">
                    {visibleListing.folders.map((folder) => (
                      <button
                        key={`folder:${folder.path}`}
                        type="button"
                        className="win-row folder"
                        onClick={() => openDir(folder.path)}
                        title={folder.path}
                      >
                        <span className="win-cell win-col-name">
                          <FileTypeIcon folder size={16} />
                          <span className="win-name-text">{folder.name}</span>
                        </span>
                        <span className="win-cell win-col-location">
                          {dirnameOf(folder.path) || '根目录'}
                        </span>
                        <span className="win-cell win-col-type">文件夹</span>
                        <span className="win-cell win-col-action">{folder.fileCount} 项变更</span>
                        <span className="win-cell win-col-size" />
                      </button>
                    ))}
                    {visibleListing.files.map((item) => {
                      const active = item.change.path === selectedPath
                      const meta = ACTION_META[item.change.action]
                      return (
                        <button
                          key={item.change.path}
                          type="button"
                          role="option"
                          aria-selected={active}
                          className={cn('win-row', active && 'sel')}
                          onClick={() => selectFile(item.change.path)}
                          onDoubleClick={(event) => {
                            event.preventDefault()
                            openPreviewWindow(item)
                          }}
                          title={item.change.path}
                        >
                          <span className="win-cell win-col-name">
                            <FileTypeIcon path={item.change.path} size={16} />
                            <span className="win-name-text">{basenameOf(item.change.path)}</span>
                            <Badge variant="outline" className={meta.className}>
                              {meta.letter}
                            </Badge>
                          </span>
                          <span className="win-cell win-col-location">
                            {dirnameOf(item.change.path) || '根目录'}
                          </span>
                          <span className="win-cell win-col-type">
                            {fileTypeLabel(item.change.path)}
                          </span>
                          <span className="win-cell win-col-action">
                            <Badge variant="outline" className={meta.className}>
                              {meta.label}
                            </Badge>
                          </span>
                          <span className="win-cell win-col-size">
                            {item.size !== null ? formatBytes(item.size) : '—'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {detailsOpen ? (
          <ResizableDetailDock storageKey={`allin:detail-width:review:${org}/${repo}`}>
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
              <div className="ws-review-dock">
                <section className="ws-review-meta-panel" aria-label="审批信息">
                  <div className="ws-review-meta-head">
                    <span className="ws-review-meta-kicker">审批单</span>
                    <Badge variant="outline" className={STATUS_META[status].className}>
                      {STATUS_META[status].label}
                    </Badge>
                    <span className="ws-review-meta-id">#{submission.id.slice(0, 10)}</span>
                  </div>
                  <div className="ws-review-meta-title">{submission.title}</div>
                  <div className="ws-review-meta-line">
                    提交人 {authorName} · 基线 r{submission.baseRevision} ·{' '}
                    {formatTime(submission.createdAt)}
                  </div>
                  {submission.description && (
                    <p className="ws-review-meta-desc">{submission.description}</p>
                  )}
                  <div className="ws-review-history">
                    <span className="ws-review-history-title">
                      评审记录 <span className="cnt">{reviews.length}</span>
                    </span>
                    {reviews.length === 0 ? (
                      <span className="ide-hint">还没有评审记录，等待评审。</span>
                    ) : (
                      reviews.map((item) => (
                        <div key={item.id} className="ide-review-note">
                          <Badge
                            variant="outline"
                            className={
                              item.verdict === 'approve' ? 'ide-chip approved' : 'ide-chip rejected'
                            }
                          >
                            {item.verdict === 'approve' ? '通过' : '拒绝'}
                          </Badge>
                          <span style={{ fontWeight: 600 }}>
                            {memberNames.get(item.reviewerId) ?? item.reviewerId.slice(0, 8)}
                          </span>
                          <span className="ide-muted">{formatTime(item.createdAt)}</span>
                          {item.comment && <span className="ide-muted">· {item.comment}</span>}
                        </div>
                      ))
                    )}
                  </div>
                  {status === 'approved' && (
                    <div className="ws-review-banner approved">
                      <Info size={13} />
                      <span>审批已通过，但尚未合并到主线；合并后文件才会出现在「全部素材」。</span>
                      {!canReview && (
                        <span className="ide-hint">等待有评审权限的成员合并到主线。</span>
                      )}
                    </div>
                  )}
                  {status === 'merged' && (
                    <div className="ws-review-banner merged">
                      <Check size={13} />
                      <span>已合并到主线，文件现在可以在「全部素材」中查看。</span>
                    </div>
                  )}
                  {status === 'rejected' && (
                    <div className="ws-review-banner rejected">
                      <X size={13} />
                      <span>审批未通过，作者修改后可重新提交新的审批单。</span>
                    </div>
                  )}
                  {status === 'in_review' && !canReview && (
                    <div className="ws-review-banner info">等待评审员审批。</div>
                  )}
                </section>
                <RepoDetailPanel
                  preview={
                    selectedItem ? (
                      selectedItem.previewEntry ? (
                        <FilePreview
                          org={org}
                          repo={repo}
                          entry={selectedItem.previewEntry}
                          compact
                        />
                      ) : (
                        <div className="ide-preview-empty ide-muted">
                          {selectedItem.change.action === 'delete' && baseTreeQuery.isLoading
                            ? '正在加载基线文件…'
                            : '该变更没有可预览的对象'}
                        </div>
                      )
                    ) : undefined
                  }
                  icon={
                    selectedItem ? (
                      <FileTypeIcon path={selectedItem.change.path} size={16} />
                    ) : undefined
                  }
                  name={selectedItem ? basenameOf(selectedItem.change.path) : undefined}
                  actions={
                    selectedItem?.previewEntry ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => openPreviewWindow(selectedItem)}
                        aria-label="窗口预览"
                        title="窗口预览"
                      >
                        <ExternalLink size={14} />
                      </Button>
                    ) : undefined
                  }
                  info={selectedInfo}
                  extra={
                    selectedItem?.change.action === 'delete' ? (
                      <div className="ide-hint">
                        该文件在本次审批中被删除，当前预览为基线版本内容。
                      </div>
                    ) : undefined
                  }
                  empty={
                    !selectedItem ? (
                      <>
                        <FolderOpen size={26} />
                        <b>未选择变更文件</b>
                        <span>从目录中点击文件查看改动内容，双击可打开独立预览窗口。</span>
                      </>
                    ) : undefined
                  }
                />
              </div>
            </ToolWindow>
          </ResizableDetailDock>
        ) : (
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

      <Dialog
        open={reviewVerdict !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setReviewVerdict(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{reviewVerdict === 'reject' ? '拒绝审批' : '通过审批'}</DialogTitle>
            <DialogDescription>
              {submission.title} · 提交人 {authorName} · 基线 r{submission.baseRevision}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            className="ws-review-comment"
            placeholder="写下评审意见（可选）…"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <p className="ide-hint">通过后还需合并到主线，文件才会出现在「全部素材」。</p>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setReviewVerdict(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant={reviewVerdict === 'reject' ? 'outline' : 'default'}
              disabled={pending}
              onClick={() => reviewVerdict && review.mutate(reviewVerdict)}
            >
              {reviewVerdict === 'reject' ? '确认拒绝' : '确认通过'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
