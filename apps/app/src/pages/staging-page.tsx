import { StagedRig } from '@/components/studio/asset-editor'
import { DraftStatus } from '@/components/studio/draft-status'
import { PageLayoutTools, ActivityPanes } from '@/components/studio/workbench'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ExternalLink,
  FileUp,
  FolderOpen,
  GitBranch,
  Layers,
  LayoutGrid,
  List,
  PanelRight,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, ApiError } from '@allin-assets/api-client'
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Label,
  ToolWindow,
  cn,
} from '@allin-assets/ui'
import { EditableAddressBar } from '@/components/repo/editable-address-bar'
import { FileTypeIcon } from '@/components/repo/file-type-icon'
import { RepoDetailPanel } from '@/components/repo/repo-detail-panel'
import { ResizableDetailDock } from '@/components/repo/repo-detail-dock'
import { RepoBreadcrumb } from '@/components/repo/repo-breadcrumb'
import {
  PreviewWindowsDock,
  PreviewWindowsLayer,
  usePreviewWindows,
} from '@/components/repo/preview-windows'
import { StagedFilePreview, StagedImagePreview } from '@/components/repo/staged-file-preview'
import {
  DirectoryMenu,
  DirectoryTabsBar,
  useDirectoryTabs,
  type DirectoryPane,
} from '@/components/repo/repo-directory-tabs'
import { StagingFileThumb } from '@/components/repo/staging-file-thumb'
import { StagingSubmitDialog } from '@/components/repo/staging-submit-dialog'
import {
  ACTION_META,
  STATUS_META,
  fileTypeLabel,
  formatBytes,
  formatTime,
  isTextPath,
  previewKind,
} from '@/lib/format'
import { can } from '@/lib/permissions'
import { staging, useStagingState, type StagedAsset } from '@/lib/staging'
import { importBrowserFiles } from '@/lib/staging-files'
import { submitStagedRows, validateStagedRows } from '@/lib/submission'

const EMPTY_STAGED_ROWS: StagedAsset[] = []

interface StagingFolderListing {
  path: string
  name: string
  fileCount: number
  size: number
}

function sourceLabelOf(row: StagedAsset): string {
  return row.source === 'zip' ? 'ZIP 解压' : row.source === 'folder' ? '文件夹' : '文件'
}

function parentDirOf(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash < 0 ? '' : path.slice(0, slash)
}

/** 按目标路径把当前修改列表的暂存素材拆成目录浏览结构（与左侧目录树 / 资源管理器联动） */
function buildStagingListing(
  rows: StagedAsset[],
  dir: string,
): { folders: StagingFolderListing[]; files: StagedAsset[] } {
  const prefix = dir ? `${dir}/` : ''
  const folderMap = new Map<string, StagingFolderListing>()
  const files: StagedAsset[] = []
  for (const row of rows) {
    const path = row.path.trim()
    if (!path) continue
    if (dir && !path.startsWith(prefix)) continue
    const rest = dir ? path.slice(prefix.length) : path
    if (!rest) continue
    const slash = rest.indexOf('/')
    if (slash === -1) {
      files.push(row)
      continue
    }
    const name = rest.slice(0, slash)
    const folderPath = dir ? `${dir}/${name}` : name
    let folder = folderMap.get(folderPath)
    if (!folder) {
      folder = { path: folderPath, name, fileCount: 0, size: 0 }
      folderMap.set(folderPath, folder)
    }
    folder.fileCount += 1
    folder.size += row.file.size
  }
  files.sort((a, b) => a.path.localeCompare(b.path))
  return {
    folders: [...folderMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    files,
  }
}

type StagingSortKey = 'name' | 'path' | 'size' | 'action'

/** 按名称 / 路径 / 大小 / 提交动作排序暂存素材 */
function sortStagingFiles(
  files: StagedAsset[],
  sortKey: StagingSortKey,
  sortDir: 'asc' | 'desc',
  existingPaths: Set<string>,
): StagedAsset[] {
  const factor = sortDir === 'asc' ? 1 : -1
  return [...files].sort((a, b) => {
    let result: number
    if (sortKey === 'name') result = a.file.name.localeCompare(b.file.name)
    else if (sortKey === 'path') result = a.path.localeCompare(b.path)
    else if (sortKey === 'size') result = a.file.size - b.file.size
    else {
      const aModify = existingPaths.has(a.path.trim()) ? 1 : 0
      const bModify = existingPaths.has(b.path.trim()) ? 1 : 0
      result = aModify - bModify
    }
    if (result === 0) result = a.path.localeCompare(b.path)
    return result * factor
  })
}

/**
 * 暂存区资源管理器：把暂存区当作仓库下的一个目录浏览，修改列表（changelist）作为 Git 风格分组，
 * 支持图标 / 列表视图、右侧详情与目标路径编辑、选中素材移动修改列表以及提交审批弹窗。
 */
export function StagingPage() {
  const { org = '', repo = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const previewWindows = usePreviewWindows()
  const [searchParams, setSearchParams] = useSearchParams()
  const currentDir = (searchParams.get('dir') ?? '').replace(/^\/+|\/+$/g, '')
  const stagingState = useStagingState()
  const [dragActive, setDragActive] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortKey, setSortKey] = useState<StagingSortKey>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [moveTarget, setMoveTarget] = useState('__new__')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [detailsOpen, setDetailsOpen] = useState(true)

  const [activeRowId, setActiveRowId] = useState<string | null>(null)
  const [submitOpen, setSubmitOpen] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)
  const selectAllRef = useRef<HTMLInputElement>(null)

  const orgQuery = useQuery({
    queryKey: ['org', org],
    queryFn: () => api.org(org),
    enabled: !!org,
  })
  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org, repo),
    enabled: !!org && !!repo,
  })
  const membersQuery = useQuery({
    queryKey: ['members', org],
    queryFn: () => api.members(org),
    enabled: !!org,
  })
  const commitsQuery = useQuery({
    queryKey: ['commits', org, repo],
    queryFn: () => api.commits(org, repo, 100),
    enabled: !!org && !!repo,
  })
  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const treeQuery = useQuery({
    queryKey: ['tree', org, repo, latest],
    queryFn: () => api.tree(org, repo, latest),
    enabled: !!org && !!repo && latest > 0,
  })
  const submissionsQuery = useQuery({
    queryKey: ['submissions', org, repo],
    queryFn: () => api.submissions(org, repo),
    enabled: !!org && !!repo,
  })
  const diffFrom = Math.max(latest - 1, 0)
  const diffQuery = useQuery({
    queryKey: ['diff', org, repo, diffFrom, latest],
    queryFn: () => api.diff(org, repo, diffFrom, latest),
    enabled: !!org && !!repo && latest > 0,
  })
  const diffEntries = diffQuery.data?.entries ?? []
  const submissions = submissionsQuery.data?.items ?? []

  const existingPaths = useMemo(
    () => new Set((treeQuery.data?.entries ?? []).map((entry) => entry.path)),
    [treeQuery.data],
  )
  const revisions = useMemo(
    () => [...(commitsQuery.data?.items ?? [])].sort((a, b) => b.number - a.number),
    [commitsQuery.data],
  )
  const authorNames = useMemo(
    () =>
      new Map(
        (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
      ),
    [membersQuery.data],
  )
  const latestEntry = revisions.find((revision) => revision.number === latest) ?? null
  const canWrite = !!orgQuery.data && can(orgQuery.data.role, 'repo.write')

  useEffect(() => {
    if (org && repo && stagingState.batches.length === 0) staging.ensureBatch()
  }, [org, repo, stagingState.batches.length])

  const batches = stagingState.batches
  const activeBatch =
    batches.find((batch) => batch.id === stagingState.activeBatchId) ?? batches[0] ?? null
  const activeBatchId = activeBatch?.id ?? null
  const title = activeBatch?.title ?? ''
  const description = activeBatch?.description ?? ''
  const setTitle = (title: string) => {
    if (activeBatch) staging.describe(activeBatch.id, { title })
  }
  const setDescription = (description: string) => {
    if (activeBatch) staging.describe(activeBatch.id, { description })
  }
  const rows = activeBatch?.rows ?? EMPTY_STAGED_ROWS
  const searchActive = searchQuery.trim().length > 0
  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return rows
    return rows.filter((row) => row.path.toLowerCase().includes(query))
  }, [rows, searchQuery])
  const listing = useMemo(
    () => buildStagingListing(filteredRows, currentDir),
    [filteredRows, currentDir],
  )
  const folders = listing.folders
  const visibleFiles = useMemo(
    () => sortStagingFiles(listing.files, sortKey, sortDir, existingPaths),
    [listing.files, sortKey, sortDir, existingPaths],
  )
  const visibleSize = visibleFiles.reduce((sum, row) => sum + row.file.size, 0)
  const totalSize = rows.reduce((sum, row) => sum + row.file.size, 0)
  const totalStaged = batches.reduce((sum, batch) => sum + batch.rows.length, 0)
  const selectedRows = visibleFiles.filter((row) => selectedIds.has(row.id))
  const allSelected = visibleFiles.length > 0 && selectedRows.length === visibleFiles.length
  const someSelected = selectedRows.length > 0 && !allSelected
  const dirSegments = currentDir ? currentDir.split('/').filter(Boolean) : []
  const moveTargets = batches.filter((batch) => batch.id !== activeBatchId)
  const effectiveMoveTarget =
    moveTarget === '__new__' || moveTargets.some((batch) => batch.id === moveTarget)
      ? moveTarget
      : '__new__'
  const activeRow = activeRowId ? (rows.find((row) => row.id === activeRowId) ?? null) : null
  const activeRowAction = activeRow
    ? existingPaths.has(activeRow.path.trim())
      ? 'modify'
      : 'add'
    : 'add'
  const activeRowPreviewKind = activeRow ? previewKind(activeRow.path, activeRow.modelFormat) : null
  const activeRowCanPreview =
    activeRow !== null &&
    (activeRowPreviewKind !== 'other' ||
      isTextPath(activeRow.path) ||
      /\.(otf|ttf|woff2?)$/i.test(activeRow.path))

  const resumeSelection = useRef<string | null>(null)
  useEffect(() => {
    setSelectedIds(new Set())
    setMoveTarget('__new__')
    setActiveRowId(resumeSelection.current)
    resumeSelection.current = null
  }, [activeBatchId, currentDir, org, repo])

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev
      const existing = new Set(visibleFiles.map((row) => row.id))
      const next = new Set([...prev].filter((id) => existing.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [visibleFiles])

  useEffect(() => {
    setActiveRowId((prev) => {
      if (!prev) return prev
      return rows.some((row) => row.id === prev) ? prev : null
    })
  }, [rows])

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected
  }, [someSelected])

  const mutation = useMutation({
    mutationFn: (variables: { batchId: string; rows: StagedAsset[]; partial: boolean }) =>
      submitStagedRows({
        org,
        repo,
        title: title.trim(),
        description: description.trim() || undefined,
        latestRevision: latest,
        existingPaths,
        rows: variables.rows,
      }),
    onSuccess: (_result, variables) => {
      toast.success(
        variables.partial
          ? `已提交所选 ${variables.rows.length} 项，等待评审`
          : '已创建审批单，等待评审',
      )
      staging.finishSubmission(variables.batchId, variables.rows)
      setSelectedIds(new Set())
      setMoveTarget('__new__')
      setActiveRowId(null)
      setSubmitOpen(false)
      if (!variables.partial) updateStagingDir('')
      void queryClient.invalidateQueries({ queryKey: ['org', org] })
      void queryClient.invalidateQueries({ queryKey: ['repos', org] })
      void queryClient.invalidateQueries({ queryKey: ['repo', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['tree', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['submissions', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['commits', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['diff', org, repo] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  function updateStagingDir(path: string) {
    const next = new URLSearchParams(searchParams)
    if (path) next.set('dir', path)
    else next.delete('dir')
    setSearchParams(next)
  }

  const directoryTabs = useDirectoryTabs({
    storageKey: `allin:dir-tabs:${org}/${repo}:staging`,
    currentDir,
    onNavigatePrimary: updateStagingDir,
  })
  const splitActive = directoryTabs.split
  const secondaryDir = splitActive ? (directoryTabs.secondaryTab?.path ?? '') : null
  const secondaryListing = useMemo(
    () => (secondaryDir === null ? null : buildStagingListing(filteredRows, secondaryDir)),
    [filteredRows, secondaryDir],
  )

  function openStagedPreviewWindow(row: StagedAsset) {
    previewWindows.openWindow({
      id: `staged:${row.id}`,
      path: row.path,
      title: row.file.name,
      preview:
        canWrite && previewKind(row.path, row.modelFormat) === 'model' ? (
          <StagedRig row={row} scope={org + '/' + repo} />
        ) : (
          <StagedFilePreview row={row} />
        ),
    })
  }

  const resumeId = searchParams.get('resume')
  const resumed = useRef<string | null>(null)
  useEffect(() => {
    if (!resumeId || !canWrite || resumed.current === resumeId) return
    const batch = batches.find((b) => b.rows.some((r) => r.id === resumeId))
    const row = batch?.rows.find((r) => r.id === resumeId)
    if (!batch || !row) return
    resumed.current = resumeId
    if (batch.id !== activeBatchId) staging.setActiveBatch(batch.id)
    openStagedPreviewWindow(row)
    const next = new URLSearchParams(searchParams)
    next.delete('resume')
    const dir = row.path.split('/').slice(0, -1).join('/')
    if (dir !== currentDir || batch.id !== activeBatchId) resumeSelection.current = resumeId
    else setActiveRowId(resumeId)
    if (dir) next.set('dir', dir)
    setSearchParams(next, { replace: true, state: { openingDocument: true } })
  })
  if (orgQuery.isLoading || repoQuery.isLoading) {
    return (
      <main className="ide-center ws-root staging-root">
        <div className="ide-editor">
          <div className="ide-page">
            <span className="ide-hint">正在加载暂存区…</span>
          </div>
        </div>
      </main>
    )
  }

  if (orgQuery.isError || repoQuery.isError) {
    const queryError = orgQuery.error ?? repoQuery.error
    const notFound = queryError instanceof ApiError && queryError.status === 404
    const message = notFound
      ? '仓库不存在，或你没有访问权限'
      : ((queryError as Error | null)?.message ?? '加载失败')
    return (
      <main className="ide-center ws-root staging-root">
        <div className="ide-editor">
          <div className="ide-page">
            <p className="text-sm text-destructive">{message}</p>
            <p className="ide-hint" style={{ marginTop: 8 }}>
              <Link to={`/${org}`} style={{ color: 'var(--ide-link)' }}>
                ← 返回组织首页
              </Link>
            </p>
          </div>
        </div>
      </main>
    )
  }

  function handleAddressJump(target: { scope: 'assets' | 'staging'; dir: string }) {
    if (target.scope === 'staging') {
      updateStagingDir(target.dir)
      return
    }
    navigate(`/${org}/${repo}/assets${target.dir ? `?dir=${encodeURIComponent(target.dir)}` : ''}`)
  }

  function copyStagingAddress() {
    const text = `/${org}/${repo}/staging${currentDir ? `/${currentDir}` : ''}`
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success('已复制当前地址'))
      .catch(() => toast.error('复制失败'))
  }

  async function addFiles(files: File[]) {
    if (files.length === 0) return
    const { added, failed } = await importBrowserFiles(files, { baseDir: currentDir })
    if (failed.length > 0) toast.error(`ZIP 解压失败：${failed.join('、')}`)
    if (added > 0) toast.success(`已加入当前暂存目录：${added} 个素材`)
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    void addFiles(Array.from(input.files ?? [])).finally(() => {
      input.value = ''
    })
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragActive(false)
    if (!canWrite) return
    void addFiles(Array.from(event.dataTransfer.files))
  }

  function validateSubmission(targetRows: StagedAsset[]): boolean {
    if (!canWrite) {
      toast.error('当前角色对仓库只读，无法提交')
      return false
    }
    if (!title.trim()) {
      toast.error('请填写提交说明')
      return false
    }
    const pathError = validateStagedRows(targetRows)
    if (pathError) {
      toast.error(pathError)
      return false
    }
    return true
  }

  function submitAll() {
    if (!activeBatch) return
    if (!validateSubmission(rows)) return
    mutation.mutate({ batchId: activeBatch.id, rows, partial: false })
  }

  function submitSelected() {
    if (!activeBatch) return
    if (selectedRows.length === 0) {
      toast.error('请先勾选要提交的素材')
      return
    }
    if (!validateSubmission(selectedRows)) return
    mutation.mutate({
      batchId: activeBatch.id,
      rows: selectedRows,
      partial: selectedRows.length < rows.length,
    })
  }

  function toggleSelectRow(rowId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(rowId)) next.delete(rowId)
      else next.add(rowId)
      return next
    })
  }

  function toggleSelectAll() {
    setSelectedIds(allSelected ? new Set() : new Set(visibleFiles.map((row) => row.id)))
  }

  function moveSelectedRows() {
    if (!canWrite || !activeBatch || selectedRows.length === 0) return
    let targetId = effectiveMoveTarget
    let targetName = batches.find((batch) => batch.id === targetId)?.name ?? '新修改列表'
    if (targetId === '__new__') {
      targetId = staging.createBatch()
      targetName =
        staging.getSnapshot().batches.find((batch) => batch.id === targetId)?.name ?? targetName
    }
    const moved = staging.moveRows(
      activeBatch.id,
      selectedRows.map((row) => row.id),
      targetId,
    )
    if (moved === 0) {
      toast.error('未找到可移动的素材')
      return
    }
    setSelectedIds(new Set())
    setMoveTarget('__new__')
    toast.success(`已移动 ${moved} 项到「${targetName}」`)
  }

  function removeSelectedRows() {
    if (!canWrite || !activeBatch || selectedRows.length === 0) return
    const removed = staging.removeRows(
      activeBatch.id,
      selectedRows.map((row) => row.id),
    )
    if (removed === 0) return
    setSelectedIds(new Set())
    toast.success(`已从当前修改列表移除 ${removed} 项`)
  }

  function removeActiveRow() {
    if (!canWrite || !activeBatch || !activeRow) return
    staging.removeRow(activeBatch.id, activeRow.id)
    setSelectedIds((prev) => {
      if (!prev.has(activeRow.id)) return prev
      const next = new Set(prev)
      next.delete(activeRow.id)
      return next
    })
    setActiveRowId(null)
  }

  function selectStagedFile(rowId: string) {
    setActiveRowId(rowId)
    setDetailsOpen(true)
  }

  function handleItemKeyDown(event: ReactKeyboardEvent<HTMLElement>, rowId: string) {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    selectStagedFile(rowId)
  }

  const sortedRevisions = revisions.slice(0, 6)

  const renderSplitPane = (
    pane: DirectoryPane,
    path: string,
    paneListing: { folders: StagingFolderListing[]; files: StagedAsset[] },
  ) => {
    const focused = directoryTabs.focusedPane === pane
    const paneLabel = pane === 'primary' ? '左' : '右'
    const segments = path.split('/').filter(Boolean)
    const navigatePane = (next: string) => {
      if (pane === 'primary') updateStagingDir(next)
      else directoryTabs.navigateSecondary(next)
    }
    const paneFolders = paneListing.folders
    const paneFiles = sortStagingFiles(paneListing.files, sortKey, sortDir, existingPaths)
    return (
      <section
        key={pane}
        className={cn('ws-dir-pane', focused && 'focused')}
        aria-label={`${paneLabel}侧暂存目录窗格 ${path ? `/${path}` : '/'}`}
        onMouseDown={() => directoryTabs.setFocusedPane(pane)}
        onClick={() => directoryTabs.setFocusedPane(pane)}
      >
        <div className="ws-dir-pane-head">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={!path}
            onClick={() => navigatePane(parentDirOf(path))}
            aria-label={`${paneLabel}侧暂存目录上一级`}
            title="上一级"
          >
            <ArrowUp size={13} />
          </Button>
          <FolderOpen size={13} className="ws-dir-pane-icon" />
          <div className="ws-dir-pane-crumbs">
            <button
              type="button"
              className={cn('ws-dir-pane-crumb', !path && 'current')}
              onClick={() => navigatePane('')}
            >
              暂存区
            </button>
            {segments.map((segment, index) => {
              const partial = segments.slice(0, index + 1).join('/')
              return (
                <span key={partial} style={{ display: 'contents' }}>
                  <span className="csep">›</span>
                  <button
                    type="button"
                    className={cn('ws-dir-pane-crumb', partial === path && 'current')}
                    onClick={() => navigatePane(partial)}
                  >
                    {segment}
                  </button>
                </span>
              )
            })}
          </div>
          <span className="ide-grow" />
          <span className="ws-dir-pane-count">
            {paneFolders.length} 个文件夹 · {paneFiles.length} 项
          </span>
        </div>
        <div className="ws-dir-pane-body">
          <div className="staging-split-scroll">
            {rows.length === 0 ? (
              <div className="staging-empty staging-page-empty">
                <Archive size={24} />
                <b>当前修改列表还是空的</b>
                <span>
                  支持多选文件、整文件夹与 ZIP 自动解压，也可以把文件或压缩包直接拖到这里。
                </span>
              </div>
            ) : paneFolders.length === 0 && paneFiles.length === 0 ? (
              <div className="staging-empty staging-page-empty">
                <FolderOpen size={24} />
                <b>当前暂存目录为空</b>
                <span>这个暂存目录下还没有素材，请返回根目录或上传新的文件。</span>
                <Button type="button" variant="outline" size="sm" onClick={() => navigatePane('')}>
                  返回暂存区根目录
                </Button>
              </div>
            ) : viewMode === 'grid' ? (
              <div
                className="staging-card-grid"
                role="listbox"
                aria-label={`${paneLabel}侧暂存目录内容`}
              >
                {paneFolders.map((folder) => (
                  <button
                    key={`folder:${folder.path}`}
                    type="button"
                    className="staging-folder-card"
                    onClick={() => navigatePane(folder.path)}
                    title={folder.path}
                    aria-label={`进入暂存目录 ${folder.path}`}
                  >
                    <div className="staging-card-thumb staging-card-folder">
                      <FolderOpen size={34} />
                    </div>
                    <div className="staging-card-name">{folder.name}</div>
                    <div className="staging-card-meta">
                      {folder.fileCount} 项 · {formatBytes(folder.size)}
                    </div>
                  </button>
                ))}
                {paneFiles.map((row) => {
                  const action = existingPaths.has(row.path.trim()) ? 'modify' : 'add'
                  const active = row.id === activeRowId
                  return (
                    <div
                      key={row.id}
                      role="option"
                      aria-selected={active}
                      tabIndex={0}
                      className={cn('staging-file-card', active && 'active')}
                      onClick={() => selectStagedFile(row.id)}
                      onDoubleClick={(event) => {
                        event.preventDefault()
                        openStagedPreviewWindow(row)
                      }}
                      onKeyDown={(event) => handleItemKeyDown(event, row.id)}
                      title={`${row.path}\n${sourceLabelOf(row)} · ${formatBytes(row.file.size)}`}
                    >
                      <div className="staging-card-thumb">
                        <StagingFileThumb row={row} size={42} />
                      </div>
                      <div className="staging-card-name">{row.file.name}</div>
                      <div className="staging-card-meta">
                        <Badge variant="outline" className={ACTION_META[action].className}>
                          {ACTION_META[action].letter}
                        </Badge>
                        <span>
                          {sourceLabelOf(row)} · {formatBytes(row.file.size)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div
                className="staging-list-table"
                role="listbox"
                aria-label={`${paneLabel}侧暂存目录列表`}
              >
                <div className="staging-list-head">
                  <span className="staging-list-checkcol" />
                  <span>名称</span>
                  <span>类型</span>
                  <span>操作</span>
                  <span>大小</span>
                </div>
                <div className="staging-list-body">
                  {paneFolders.map((folder) => (
                    <button
                      key={`folder:${folder.path}`}
                      type="button"
                      className="staging-list-row folder"
                      onClick={() => navigatePane(folder.path)}
                      title={folder.path}
                    >
                      <span className="staging-list-checkcol" />
                      <span className="staging-list-name">
                        <FolderOpen size={15} className="ws-fold-ic" />
                        <span>{folder.name}</span>
                      </span>
                      <span>文件夹</span>
                      <span>—</span>
                      <span>{folder.fileCount} 项</span>
                    </button>
                  ))}
                  {paneFiles.map((row) => {
                    const action = existingPaths.has(row.path.trim()) ? 'modify' : 'add'
                    const active = row.id === activeRowId
                    return (
                      <div
                        key={row.id}
                        role="option"
                        aria-selected={active}
                        tabIndex={0}
                        className={cn('staging-list-row', active && 'active')}
                        onClick={() => selectStagedFile(row.id)}
                        onDoubleClick={(event) => {
                          event.preventDefault()
                          openStagedPreviewWindow(row)
                        }}
                        onKeyDown={(event) => handleItemKeyDown(event, row.id)}
                        title={row.path}
                      >
                        <span className="staging-list-checkcol" />
                        <span className="staging-list-name">
                          <StagingFileThumb row={row} size={18} />
                          <span>{row.file.name}</span>
                        </span>
                        <span>{sourceLabelOf(row)}</span>
                        <span>
                          <Badge variant="outline" className={ACTION_META[action].className}>
                            {ACTION_META[action].label}
                          </Badge>
                        </span>
                        <span className="staging-list-size">{formatBytes(row.file.size)}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    )
  }

  return (
    <main className="ide-center ws-root staging-root">
      <header className="ws-header-row repo-bar">
        <div className="ws-header-repo">
          <RepoBreadcrumb
            org={org}
            repo={repo}
            repoName={repoQuery.data?.repo.name}
            destination="staging"
          />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="ws-rev-trigger staging-version-trigger"
              aria-label="版本管理"
              title="版本管理与历史修订"
            >
              <GitBranch size={13} />

              <span className="ws-rev-trigger-num">r{latest}</span>
              <ChevronDown size={13} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[330px] p-1">
            <DropdownMenuLabel className="ws-rev-menu-head">
              <span>版本管理 · 当前主线 r{latest}</span>
              {latestEntry && <span>{formatTime(latestEntry.createdAt)}</span>}
            </DropdownMenuLabel>
            {latestEntry && (
              <div className="staging-version-menu-summary">
                <b>{latestEntry.message?.trim() || '（无提交说明）'}</b>
                <span>{authorNames.get(latestEntry.authorId) ?? latestEntry.authorId}</span>
              </div>
            )}
            <DropdownMenuSeparator />
            {sortedRevisions.map((revision) => (
              <DropdownMenuItem
                key={revision.id}
                className="ws-rev-option"
                onSelect={() => navigate(`/${org}/${repo}/assets?view=git&rev=${revision.number}`)}
              >
                <span className="ws-rev-option-num">r{revision.number}</span>
                <span className="ws-rev-option-main">
                  <span className="ws-rev-option-msg">
                    {revision.message?.trim() || '（无提交说明）'}
                  </span>
                  <span className="ws-rev-option-meta">
                    <span
                      className={cn('ws-rev-pill', revision.number === latest ? 'live' : 'old')}
                    >
                      {revision.number === latest ? '当前主线' : '历史快照'}
                    </span>
                    <span>{authorNames.get(revision.authorId) ?? revision.authorId}</span>
                    <span>{formatTime(revision.createdAt)}</span>
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
            {sortedRevisions.length === 0 && (
              <DropdownMenuItem disabled>还没有修订记录</DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate(`/${org}/${repo}/assets?view=git`)}>
              <GitBranch size={13} /> 打开完整版本管理
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="ide-grow" />
        <div className="repo-commands">
          <DirectoryMenu controller={directoryTabs} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="staging-add-trigger"
                aria-label="添加素材"
                disabled={!canWrite}
              >
                <FileUp size={14} /> <span className="staging-add-label">添加素材</span>
                <ChevronDown size={12} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
                <FileUp size={13} /> 多选文件
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => folderInput.current?.click()}>
                <FolderOpen size={13} /> 整文件夹
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => zipInput.current?.click()}>
                <Upload size={13} /> 上传 ZIP
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            size="sm"
            disabled={!canWrite || rows.length === 0}
            onClick={() => setSubmitOpen(true)}
          >
            <Upload size={14} /> <span>提交审批</span>
          </Button>
        </div>
        <PageLayoutTools />
      </header>
      <DirectoryTabsBar
        rootLabel="暂存区"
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
      <div className="staging-workspace">
        <div className="staging-workspace-main">
          <div className="ws-topbar staging-topbar">
            <h1 className="sr-only">暂存区</h1>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="staging-changelist-trigger"
                  aria-label="切换修改列表"
                  title="切换修改列表"
                >
                  <Layers size={13} />
                  <span className="staging-changelist-name">
                    {activeBatch?.name ?? '未选择修改列表'}
                  </span>
                  <span className="staging-changelist-count">{rows.length}</span>
                  <ChevronDown size={13} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>修改列表（changelist）</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {batches.map((batch) => (
                  <DropdownMenuItem
                    key={batch.id}
                    className={cn('staging-changelist-option', batch.id === activeBatchId && 'on')}
                    onSelect={() => staging.setActiveBatch(batch.id)}
                  >
                    <Layers size={13} />
                    <span className="staging-changelist-option-name">{batch.name}</span>
                    <span className="staging-changelist-option-count">{batch.rows.length} 项</span>
                    {batch.id === activeBatchId && <Check size={13} />}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => staging.createBatch()}>
                  <Plus size={13} /> 新建修改列表
                </DropdownMenuItem>
                {activeBatch && batches.length > 1 && (
                  <DropdownMenuItem
                    className="staging-changelist-delete"
                    onSelect={() => {
                      if (
                        !activeBatch.rows.length ||
                        window.confirm('删除此修改列表及其服务端草稿？')
                      )
                        staging.removeBatch(activeBatch.id)
                    }}
                  >
                    <X size={13} /> 删除当前修改列表
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="win-nav-btns">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={!currentDir}
                onClick={() => updateStagingDir(parentDirOf(currentDir))}
                aria-label="上一级暂存目录"
                title="上一级暂存目录"
              >
                <ArrowUp size={14} />
              </Button>
            </div>
            <EditableAddressBar
              org={org}
              repo={repo}
              scope="staging"
              dir={currentDir}
              onJump={handleAddressJump}
              onCopy={() => void copyStagingAddress()}
              title={`当前地址：/${org}/${repo}/staging${currentDir ? `/${currentDir}` : ''}`}
            >
              <div className="ide-crumbs win-crumbs">
                <button
                  type="button"
                  className={cn('win-crumb', !currentDir && 'ws-crumb-current')}
                  onClick={() => updateStagingDir('')}
                >
                  暂存区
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
                        aria-current={last ? 'location' : undefined}
                        onClick={() => updateStagingDir(partial)}
                      >
                        {segment}
                      </button>
                    </span>
                  )
                })}
              </div>
            </EditableAddressBar>
            <div className="ws-subbar staging-subbar">
              <input
                ref={fileInput}
                type="file"
                multiple
                className="hidden"
                onChange={handleInputChange}
              />
              <input
                ref={folderInput}
                type="file"
                multiple
                className="hidden"
                onChange={handleInputChange}
                {...{ webkitdirectory: '', directory: '' }}
              />
              <input
                ref={zipInput}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={handleInputChange}
              />
              <div className="staging-search">
                <Search size={13} />
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="搜索暂存素材…"
                  aria-label="搜索暂存素材"
                />
                {searchActive && (
                  <button
                    type="button"
                    className="staging-search-clear"
                    onClick={() => setSearchQuery('')}
                    aria-label="清除搜索"
                    title="清除搜索"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <span className="staging-total">
                {searchActive
                  ? `匹配 ${visibleFiles.length} 项 · ${formatBytes(visibleSize)}`
                  : `${folders.length} 个文件夹 · ${visibleFiles.length} 项 · ${formatBytes(visibleSize)}`}
              </span>
              <span className="ide-grow" />
              <select
                className="staging-move-select staging-sort-select"
                value={sortKey}
                onChange={(event) => setSortKey(event.target.value as StagingSortKey)}
                aria-label="暂存素材排序"
              >
                <option value="name">按名称</option>
                <option value="path">按路径</option>
                <option value="size">按大小</option>
                <option value="action">按操作</option>
              </select>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'))}
                aria-label={sortDir === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'}
                title={sortDir === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'}
              >
                {sortDir === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
              </Button>
              <div className="ws-view-toggle" role="group" aria-label="暂存区视图切换">
                <button
                  type="button"
                  className={cn(viewMode === 'grid' && 'on')}
                  aria-label="图标视图"
                  aria-pressed={viewMode === 'grid'}
                  title="图标视图"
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
            </div>
          </div>
          <div className="staging-explorer-main">
            {!splitActive && visibleFiles.length > 0 && (
              <div className="staging-select-bar" aria-label="选择修改列表素材">
                <label className="staging-select-all">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allSelected}
                    disabled={!canWrite}
                    onChange={toggleSelectAll}
                  />
                  <span>全选当前目录</span>
                </label>
                <span className="staging-select-info">
                  {selectedRows.length > 0
                    ? `已选 ${selectedRows.length} 项`
                    : '勾选当前目录素材可移动到其他修改列表，或仅提交所选'}
                </span>
                {selectedRows.length > 0 && (
                  <>
                    <select
                      className="staging-move-select"
                      value={effectiveMoveTarget}
                      onChange={(event) => setMoveTarget(event.target.value)}
                      aria-label="移动到修改列表"
                      disabled={!canWrite}
                    >
                      {moveTargets.map((batch) => (
                        <option key={batch.id} value={batch.id}>
                          {batch.name} ({batch.rows.length})
                        </option>
                      ))}
                      <option value="__new__">＋ 新建修改列表</option>
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={!canWrite}
                      onClick={moveSelectedRows}
                    >
                      <ArrowRight size={12} /> 移动
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      disabled={!canWrite}
                      onClick={removeSelectedRows}
                    >
                      <X size={12} /> 移除所选
                    </Button>
                  </>
                )}
              </div>
            )}

            {dragActive && (
              <div className="staging-drag-overlay" aria-hidden="true">
                <FileUp size={28} />
                <b>松开加入暂存区</b>
                <span>文件、整文件夹或 ZIP 会自动解压并加入当前修改列表</span>
              </div>
            )}

            <div
              className={cn(
                'staging-drop',
                'staging-explorer-content',
                splitActive && 'split',
                dragActive && 'dragging',
                !canWrite && 'readonly',
              )}
              onDragOver={(event) => {
                event.preventDefault()
                if (canWrite) setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
            >
              {splitActive ? (
                <div className="ws-split-view staging-split-view">
                  {renderSplitPane('primary', currentDir, { folders, files: visibleFiles })}
                  {renderSplitPane(
                    'secondary',
                    secondaryDir ?? '',
                    secondaryListing ?? { folders: [], files: [] },
                  )}
                </div>
              ) : rows.length === 0 ? (
                <div className="staging-empty staging-page-empty">
                  <Archive size={24} />
                  <b>当前修改列表还是空的</b>
                  <span>
                    支持多选文件、整文件夹与 ZIP 自动解压，也可以把文件或压缩包直接拖到这里。
                  </span>
                  <div className="staging-empty-actions">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canWrite}
                      onClick={() => fileInput.current?.click()}
                    >
                      <FileUp size={13} /> 多选文件
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canWrite}
                      onClick={() => folderInput.current?.click()}
                    >
                      <FolderOpen size={13} /> 整文件夹
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canWrite}
                      onClick={() => zipInput.current?.click()}
                    >
                      <Upload size={13} /> 上传 ZIP
                    </Button>
                  </div>
                </div>
              ) : folders.length === 0 && visibleFiles.length === 0 ? (
                <div className="staging-empty staging-page-empty">
                  {searchActive ? <Search size={24} /> : <FolderOpen size={24} />}
                  <b>{searchActive ? '没有匹配的暂存素材' : '当前暂存目录为空'}</b>
                  <span>
                    {searchActive
                      ? `没有找到包含“${searchQuery.trim()}”的文件，试试其他关键词或清除搜索。`
                      : '这个暂存目录下还没有素材，请返回根目录或上传新的文件。'}
                  </span>
                  {searchActive ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSearchQuery('')}
                    >
                      清除搜索
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => updateStagingDir('')}
                    >
                      返回暂存区根目录
                    </Button>
                  )}
                </div>
              ) : viewMode === 'grid' ? (
                <div
                  className="staging-card-grid"
                  role="listbox"
                  aria-label="暂存目录内容"
                  aria-multiselectable="true"
                >
                  {folders.map((folder) => (
                    <button
                      key={`folder:${folder.path}`}
                      type="button"
                      className="staging-folder-card"
                      onClick={() => updateStagingDir(folder.path)}
                      title={folder.path}
                      aria-label={`进入暂存目录 ${folder.path}`}
                    >
                      <div className="staging-card-thumb staging-card-folder">
                        <FolderOpen size={34} />
                      </div>
                      <div className="staging-card-name">{folder.name}</div>
                      <div className="staging-card-meta">
                        {folder.fileCount} 项 · {formatBytes(folder.size)}
                      </div>
                    </button>
                  ))}
                  {visibleFiles.map((row) => {
                    const action = existingPaths.has(row.path.trim()) ? 'modify' : 'add'
                    const active = row.id === activeRowId
                    const checked = selectedIds.has(row.id)
                    return (
                      <div
                        key={row.id}
                        role="option"
                        aria-selected={active}
                        tabIndex={0}
                        className={cn(
                          'staging-file-card',
                          active && 'active',
                          checked && 'checked',
                        )}
                        onClick={() => selectStagedFile(row.id)}
                        onDoubleClick={(event) => {
                          event.preventDefault()
                          openStagedPreviewWindow(row)
                        }}
                        onKeyDown={(event) => handleItemKeyDown(event, row.id)}
                        title={`${row.path}\n${sourceLabelOf(row)} · ${formatBytes(row.file.size)}`}
                      >
                        <label
                          className="staging-card-check"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!canWrite}
                            onChange={() => toggleSelectRow(row.id)}
                            aria-label={`选择 ${row.path}`}
                          />
                        </label>
                        <div className="staging-card-thumb">
                          <StagingFileThumb row={row} size={42} />
                        </div>
                        <div className="staging-card-name">{row.file.name}</div>
                        <div className="staging-card-meta">
                          <Badge variant="outline" className={ACTION_META[action].className}>
                            {ACTION_META[action].letter}
                          </Badge>
                          <span>
                            {sourceLabelOf(row)} · {formatBytes(row.file.size)}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div
                  className="staging-list-table"
                  role="listbox"
                  aria-label="暂存目录列表"
                  aria-multiselectable="true"
                >
                  <div className="staging-list-head">
                    <span className="staging-list-checkcol" />
                    <span>名称</span>
                    <span>类型</span>
                    <span>操作</span>
                    <span>大小</span>
                  </div>
                  <div className="staging-list-body">
                    {folders.map((folder) => (
                      <button
                        key={`folder:${folder.path}`}
                        type="button"
                        className="staging-list-row folder"
                        onClick={() => updateStagingDir(folder.path)}
                        title={folder.path}
                      >
                        <span className="staging-list-checkcol" />
                        <span className="staging-list-name">
                          <FolderOpen size={15} className="ws-fold-ic" />
                          <span>{folder.name}</span>
                        </span>
                        <span>文件夹</span>
                        <span>—</span>
                        <span>{folder.fileCount} 项</span>
                      </button>
                    ))}
                    {visibleFiles.map((row) => {
                      const action = existingPaths.has(row.path.trim()) ? 'modify' : 'add'
                      const active = row.id === activeRowId
                      const checked = selectedIds.has(row.id)
                      return (
                        <div
                          key={row.id}
                          role="option"
                          aria-selected={active}
                          tabIndex={0}
                          className={cn(
                            'staging-list-row',
                            active && 'active',
                            checked && 'checked',
                          )}
                          onClick={() => selectStagedFile(row.id)}
                          onDoubleClick={(event) => {
                            event.preventDefault()
                            openStagedPreviewWindow(row)
                          }}
                          onKeyDown={(event) => handleItemKeyDown(event, row.id)}
                          title={row.path}
                        >
                          <span className="staging-list-checkcol">
                            <input
                              type="checkbox"
                              className="staging-check"
                              checked={checked}
                              disabled={!canWrite}
                              onClick={(event) => event.stopPropagation()}
                              onChange={() => toggleSelectRow(row.id)}
                              aria-label={`选择 ${row.path}`}
                            />
                          </span>
                          <span className="staging-list-name">
                            <StagingFileThumb row={row} size={18} />
                            <span>{row.file.name}</span>
                          </span>
                          <span>{sourceLabelOf(row)}</span>
                          <span>
                            <Badge variant="outline" className={ACTION_META[action].className}>
                              {ACTION_META[action].label}
                            </Badge>
                          </span>
                          <span className="staging-list-size">{formatBytes(row.file.size)}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {detailsOpen && (
          <ResizableDetailDock storageKey={`allin:detail-width:${org}/${repo}`}>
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
              <RepoDetailPanel
                actions={
                  activeRow ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => openStagedPreviewWindow(activeRow)}
                      aria-label="窗口预览"
                      title="窗口预览"
                    >
                      <ExternalLink size={14} />
                    </Button>
                  ) : undefined
                }
                preview={
                  activeRow ? (
                    activeRowPreviewKind === 'image' ? (
                      <StagedImagePreview row={activeRow} compact />
                    ) : activeRowCanPreview ? (
                      <StagedFilePreview row={activeRow} compact />
                    ) : (
                      <div className="ws-detail-thumb-center">
                        <StagingFileThumb row={activeRow} size={96} />
                      </div>
                    )
                  ) : undefined
                }
                icon={
                  activeRow ? (
                    <FileTypeIcon
                      modelFormat={activeRow.modelFormat}
                      path={activeRow.path}
                      size={16}
                    />
                  ) : undefined
                }
                name={activeRow ? activeRow.file.name : undefined}
                info={
                  activeRow
                    ? [
                        {
                          label: '类型',
                          value: fileTypeLabel(activeRow.path, activeRow.modelFormat),
                        },
                        { label: '大小', value: formatBytes(activeRow.file.size) },
                        {
                          label: '提交动作',
                          value: (
                            <Badge
                              variant="outline"
                              className={ACTION_META[activeRowAction].className}
                            >
                              {ACTION_META[activeRowAction].label}
                            </Badge>
                          ),
                        },
                        { label: '来源', value: sourceLabelOf(activeRow) },
                        { label: '修改列表', value: activeBatch?.name ?? '—' },
                        {
                          label: '位置',
                          value: parentDirOf(activeRow.path)
                            ? `/${parentDirOf(activeRow.path)}`
                            : '暂存区根目录',
                        },
                      ]
                    : []
                }
                extra={
                  activeRow ? (
                    <>
                      <div className="staging-details-edit">
                        <Label htmlFor="staging-detail-path">目标路径</Label>
                        <Input
                          id="staging-detail-path"
                          className="staging-detail-path-input"
                          value={activeRow.path}
                          disabled={!canWrite}
                          onChange={(event) =>
                            activeBatch &&
                            staging.updateRowPath(activeBatch.id, activeRow.id, event.target.value)
                          }
                          aria-label="目标路径"
                        />
                      </div>
                      <div className="staging-details-actions">
                        <label className="staging-select-all">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(activeRow.id)}
                            disabled={!canWrite}
                            onChange={() => toggleSelectRow(activeRow.id)}
                          />
                          <span>选择用于批量操作</span>
                        </label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canWrite}
                          onClick={removeActiveRow}
                        >
                          <X size={13} /> 移除素材
                        </Button>
                      </div>
                    </>
                  ) : undefined
                }
                empty={
                  !activeRow ? (
                    <>
                      <Archive size={26} />
                      <b>未选择暂存素材</b>
                      <span>
                        点击文件查看详情并编辑目标路径；勾选素材可移动到其他修改列表或仅提交所选。
                      </span>
                    </>
                  ) : undefined
                }
              />
            </ToolWindow>
          </ResizableDetailDock>
        )}
        {!detailsOpen && (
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
                        [
                          'add',
                          '新增',
                          diffEntries.filter((entry) => entry.action === 'add').length,
                        ],
                        [
                          'modify',
                          '修改',
                          diffEntries.filter((entry) => entry.action === 'modify').length,
                        ],
                        [
                          'delete',
                          '删除',
                          diffEntries.filter((entry) => entry.action === 'delete').length,
                        ],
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
                        onClick={() =>
                          navigate(`/${org}/${repo}/assets?file=${encodeURIComponent(entry.path)}`)
                        }
                        title={
                          entry.action === 'delete'
                            ? `${entry.path}（已删除）`
                            : `在素材页查看 ${entry.path}`
                        }
                      >
                        <Badge variant="outline" className={ACTION_META[entry.action].className}>
                          {ACTION_META[entry.action].letter}
                        </Badge>
                        <span className="ws-change-name">
                          {entry.path.split('/').pop() ?? entry.path}
                        </span>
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
                      className={cn('ws-history-row', item.number === latest && 'on')}
                    >
                      <button
                        type="button"
                        className="ws-history-main"
                        onClick={() =>
                          navigate(`/${org}/${repo}/assets?view=git&rev=${item.number}`)
                        }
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
                        onClick={() =>
                          navigate(`/${org}/${repo}/assets?view=git&rev=${item.number}`)
                        }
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
                      onClick={() =>
                        navigate(`/${org}/${repo}/assets?view=review&submission=${item.id}`)
                      }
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
      </ActivityPanes>

      <div className="staging-statusbar">
        <DraftStatus />
        <span>
          {batches.length} 个修改列表 · {totalStaged} 项待提交
        </span>
        <span className="ide-grow" />
        <span>
          {activeBatch?.name ?? '未选择修改列表'} · {rows.length} 项 · {formatBytes(totalSize)}
        </span>
        <span>
          {currentDir ? `/${currentDir}` : '/'} · {folders.length} 文件夹 / {visibleFiles.length}{' '}
          素材
        </span>
      </div>

      <StagingSubmitDialog
        open={submitOpen}
        onOpenChange={setSubmitOpen}
        latestRevision={latest}
        changelistName={activeBatch?.name ?? '未选择修改列表'}
        rowCount={rows.length}
        selectedCount={selectedRows.length}
        canWrite={canWrite}
        pending={mutation.isPending}
        title={title}
        description={description}
        onTitleChange={setTitle}
        onDescriptionChange={setDescription}
        onSubmitAll={submitAll}
        onSubmitSelected={submitSelected}
      />
    </main>
  )
}
