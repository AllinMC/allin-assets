import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  FileUp,
  FolderOpen,
  GitBranch,
  Plus,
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
  type FormEvent,
} from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api } from '@allin-assets/api-client'
import { Badge, Button, Input, Label, Textarea, cn } from '@allin-assets/ui'
import { RepoBreadcrumb } from '@/components/repo/repo-breadcrumb'
import { ACTION_META, formatBytes, formatTime } from '@/lib/format'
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

function parentDirOf(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash < 0 ? '' : path.slice(0, slash)
}

/** 按目标路径把当前修改列表的暂存素材拆成目录浏览结构（与资源管理器/左侧目录树联动） */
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
  return {
    folders: [...folderMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    files,
  }
}

/**
 * 专用暂存区目录页：以独立目录形式管理多个修改列表（changelist）、直接调整待提交素材，
 * 可勾选素材移入其他修改列表并分批提交审批，并在右侧带上主线版本管理与历史修订入口。
 */
export function StagingPage() {
  const { org = '', repo = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const currentDir = (searchParams.get('dir') ?? '').replace(/^\/+|\/+$/g, '')
  const stagingState = useStagingState()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [moveTarget, setMoveTarget] = useState('__new__')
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
    if (org && repo) staging.setScope(`${org}/${repo}`)
  }, [org, repo])

  useEffect(() => {
    if (org && repo && stagingState.batches.length === 0) staging.ensureBatch()
  }, [org, repo, stagingState.batches.length])

  const batches = stagingState.batches
  const activeBatch =
    batches.find((batch) => batch.id === stagingState.activeBatchId) ?? batches[0] ?? null
  const activeBatchId = activeBatch?.id ?? null
  const rows = activeBatch?.rows ?? EMPTY_STAGED_ROWS
  const listing = useMemo(() => buildStagingListing(rows, currentDir), [rows, currentDir])
  const folders = listing.folders
  const visibleFiles = listing.files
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

  useEffect(() => {
    setSelectedIds(new Set())
    setMoveTarget('__new__')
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
      const currentBatch = staging
        .getSnapshot()
        .batches.find((batch) => batch.id === variables.batchId)
      if (currentBatch) {
        const submittedIds = new Set(variables.rows.map((row) => row.id))
        const remaining = currentBatch.rows.filter((row) => !submittedIds.has(row.id))
        if (remaining.length === 0) staging.removeBatch(currentBatch.id)
        else staging.removeRows(currentBatch.id, [...submittedIds])
      }
      setSelectedIds(new Set())
      setMoveTarget('__new__')
      setTitle('')
      setDescription('')
      void queryClient.invalidateQueries({ queryKey: ['repo', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['tree', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['submissions', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['commits', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['diff', org, repo] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  async function addFiles(files: File[]) {
    if (files.length === 0) return
    const { added, failed } = await importBrowserFiles(files, { baseDir: currentDir })
    if (failed.length > 0) toast.error(`ZIP 解压失败：${failed.join('、')}`)
    if (added > 0) toast.success(`已加入当前暂存目录：${added} 个素材`)
  }

  function updateStagingDir(path: string) {
    const next = new URLSearchParams(searchParams)
    if (path) next.set('dir', path)
    else next.delete('dir')
    setSearchParams(next)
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

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!activeBatch) return
    if (!validateSubmission(rows)) return
    mutation.mutate({ batchId: activeBatch.id, rows, partial: false })
  }

  function handleSubmitSelected() {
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

  return (
    <main className="ide-center ws-root staging-root">
      <div className="ws-topbar staging-topbar">
        <div
          className="win-address ws-address"
          aria-label="地址栏"
          title={`当前地址：/${org}/${repo}/staging`}
        >
          <RepoBreadcrumb
            org={org}
            repo={repo}
            repoName={repoQuery.data?.repo.name}
            destination="staging"
          />
          <span className="ws-address-sep" aria-hidden="true">
            ›
          </span>
          <div className="ide-crumbs win-crumbs">
            <span className="ws-crumb-current staging-crumb-current">
              <Archive size={12} /> 暂存区
            </span>
          </div>
        </div>
        <span className="ide-grow" />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => navigate(`/${org}/${repo}/assets`)}
        >
          <FolderOpen size={14} /> 返回资源管理器
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => navigate(`/${org}/${repo}/assets?view=git`)}
        >
          <GitBranch size={14} /> 版本管理
        </Button>
      </div>

      <div className="staging-page-scroll">
        <div className="staging-page-grid">
          <section className="staging-page-main" aria-label="暂存区内容">
            <div className="staging-page-head">
              <div>
                <h1 className="staging-page-title">
                  <Archive size={18} /> 暂存区
                </h1>
                <p className="staging-page-desc">
                  仓库专用暂存目录：上传的素材先留在当前浏览器会话的暂存区里，可创建多个修改列表（changelist）分批整理、移动素材、调整目标路径，确认后再提交为审批单。
                </p>
              </div>
              <div className="staging-page-stats">
                <Badge variant="outline">{batches.length} 个修改列表</Badge>
                <Badge variant="outline">{totalStaged} 项待提交</Badge>
                <Badge variant="outline">基线 r{latest}</Badge>
              </div>
            </div>

            {!canWrite && (
              <div className="staging-readonly-banner">
                当前角色对仓库只读，可查看暂存目录内容，但不能上传或提交。
              </div>
            )}

            <div
              className="staging-tabs staging-page-tabs"
              role="tablist"
              aria-label="修改列表切换"
            >
              {batches.map((batch) => {
                const active = batch.id === activeBatch?.id
                return (
                  <div key={batch.id} className={cn('staging-tab', active && 'on')}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className="staging-tab-main"
                      onClick={() => staging.setActiveBatch(batch.id)}
                    >
                      {batch.name}
                      <span className="staging-tab-count">{batch.rows.length}</span>
                    </button>
                    <button
                      type="button"
                      className="staging-tab-close"
                      aria-label={`删除 ${batch.name}`}
                      onClick={() => staging.removeBatch(batch.id)}
                    >
                      <X size={11} />
                    </button>
                  </div>
                )
              })}
              <Button type="button" variant="ghost" size="xs" onClick={() => staging.createBatch()}>
                <Plus size={12} /> 新建修改列表
              </Button>
            </div>

            <div className="staging-dir-bar" aria-label="暂存目录导航">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={!currentDir}
                onClick={() => updateStagingDir(parentDirOf(currentDir))}
                aria-label="上一级暂存目录"
                title="上一级暂存目录"
              >
                <ArrowUp size={13} />
              </Button>
              <div className="staging-dir-crumbs">
                <button
                  type="button"
                  className={cn('staging-dir-crumb', !currentDir && 'current')}
                  onClick={() => updateStagingDir('')}
                >
                  暂存区
                </button>
                {dirSegments.map((segment, index) => {
                  const partial = dirSegments.slice(0, index + 1).join('/')
                  const last = index === dirSegments.length - 1
                  return (
                    <span key={partial} className="staging-dir-seg">
                      <ChevronRight size={11} />
                      <button
                        type="button"
                        className={cn('staging-dir-crumb', last && 'current')}
                        onClick={() => updateStagingDir(partial)}
                      >
                        {segment}
                      </button>
                    </span>
                  )
                })}
              </div>
              <span className="staging-dir-meta">
                {folders.length} 个文件夹 · {visibleFiles.length} 个素材
              </span>
            </div>

            <div className="staging-actions staging-page-actions">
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
              <span className="staging-total">
                {folders.length} 个文件夹 · {visibleFiles.length} 项 · {formatBytes(visibleSize)}
              </span>
            </div>

            {visibleFiles.length > 0 && (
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

            <div
              className={cn(
                'staging-drop',
                'staging-page-drop',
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
              {rows.length === 0 ? (
                <div className="staging-empty staging-page-empty">
                  <Archive size={24} />
                  <b>当前修改列表还是空的</b>
                  <span>
                    支持多选文件、整文件夹与 ZIP 自动解压，也可以把文件或压缩包直接拖到这里。
                  </span>
                </div>
              ) : folders.length === 0 && visibleFiles.length === 0 ? (
                <div className="staging-empty staging-page-empty">
                  <FolderOpen size={24} />
                  <b>当前暂存目录为空</b>
                  <span>这个暂存目录下还没有素材，请返回根目录或上传新的文件。</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => updateStagingDir('')}
                  >
                    返回暂存区根目录
                  </Button>
                </div>
              ) : (
                <>
                  {folders.map((folder) => (
                    <button
                      key={`folder:${folder.path}`}
                      type="button"
                      className="staging-row staging-page-row staging-folder-row"
                      onClick={() => updateStagingDir(folder.path)}
                      title={folder.path}
                      aria-label={`进入暂存目录 ${folder.path}`}
                    >
                      <FolderOpen size={15} className="ws-fold-ic" />
                      <span className="staging-folder-name">{folder.name}</span>
                      <span className="staging-folder-meta">
                        {folder.fileCount} 项 · {formatBytes(folder.size)}
                      </span>
                      <ChevronRight size={13} className="staging-folder-chev" />
                    </button>
                  ))}
                  {visibleFiles.map((row) => {
                    const action = existingPaths.has(row.path.trim()) ? 'modify' : 'add'
                    const sourceLabel =
                      row.source === 'zip'
                        ? 'ZIP 解压'
                        : row.source === 'folder'
                          ? '文件夹'
                          : '文件'
                    return (
                      <div key={row.id} className="staging-row staging-page-row">
                        <input
                          type="checkbox"
                          className="staging-check"
                          checked={selectedIds.has(row.id)}
                          disabled={!canWrite}
                          onChange={() => toggleSelectRow(row.id)}
                          aria-label={`选择 ${row.path || row.file.name}`}
                        />
                        <Badge variant="outline" className={ACTION_META[action].className}>
                          {ACTION_META[action].letter}
                        </Badge>
                        <div className="staging-row-main">
                          <input
                            className="staging-row-path"
                            value={row.path}
                            disabled={!canWrite}
                            onChange={(event) =>
                              activeBatch &&
                              staging.updateRowPath(activeBatch.id, row.id, event.target.value)
                            }
                            aria-label="目标路径"
                          />
                          <span className="staging-row-meta">
                            {ACTION_META[action].label} · {row.file.name} · {sourceLabel} ·{' '}
                            {formatBytes(row.file.size)}
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label="移除"
                          disabled={!canWrite}
                          onClick={() => activeBatch && staging.removeRow(activeBatch.id, row.id)}
                        >
                          <X />
                        </Button>
                      </div>
                    )
                  })}
                </>
              )}
            </div>

            <form className="staging-submit" onSubmit={handleSubmit}>
              <div className="staging-submit-head">
                <b>提交当前修改列表</b>
                <span>
                  基于主线 r{latest}{' '}
                  创建审批单；已存在的路径会自动按“修改”提交，对象会在浏览器内计算 sha256
                  后按需上传。可切换到其他修改列表分批提交，也可仅提交勾选的素材。
                </span>
              </div>
              <div className="staging-submit-fields">
                <div className="staging-field">
                  <Label htmlFor="staging-submit-title">提交说明</Label>
                  <Input
                    id="staging-submit-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="例如：新增贴图与模型"
                    disabled={!canWrite}
                  />
                </div>
                <div className="staging-field">
                  <Label htmlFor="staging-submit-desc">描述（可选）</Label>
                  <Textarea
                    id="staging-submit-desc"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="补充说明…"
                    rows={2}
                    disabled={!canWrite}
                  />
                </div>
              </div>
              <div className="staging-submit-actions">
                <span className="staging-submit-summary">
                  {activeBatch?.name ?? '未选择修改列表'} · {rows.length} 项 ·{' '}
                  {formatBytes(totalSize)}
                </span>
                <div className="staging-submit-buttons">
                  {selectedRows.length > 0 && selectedRows.length < rows.length && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!canWrite || mutation.isPending}
                      onClick={handleSubmitSelected}
                    >
                      仅提交所选（{selectedRows.length} 项）
                    </Button>
                  )}
                  <Button
                    type="submit"
                    disabled={!canWrite || mutation.isPending || rows.length === 0}
                  >
                    {mutation.isPending ? '上传中…' : '提交当前修改列表'}
                  </Button>
                </div>
              </div>
            </form>
          </section>

          <aside className="staging-page-side" aria-label="版本管理与说明">
            <section className="staging-side-card">
              <div className="staging-side-head">
                <span className="staging-side-title">
                  <GitBranch size={14} /> 版本管理
                </span>
                <Link to={`/${org}/${repo}/assets?view=git`} className="staging-side-link">
                  打开版本管理 ›
                </Link>
              </div>
              <div className="staging-version-current">
                <div className="staging-version-current-head">
                  <Badge variant="outline" className="staging-version-live">
                    当前主线 r{latest}
                  </Badge>
                  <span>{latestEntry ? formatTime(latestEntry.createdAt) : '尚无修订'}</span>
                </div>
                <b>{latestEntry?.message?.trim() || (latest ? '（无提交说明）' : '空仓库')}</b>
                {latestEntry && (
                  <span>{authorNames.get(latestEntry.authorId) ?? latestEntry.authorId}</span>
                )}
              </div>
              <div className="staging-version-list">
                {commitsQuery.isLoading ? (
                  <div className="staging-side-empty">正在加载版本历史…</div>
                ) : revisions.length === 0 ? (
                  <div className="staging-side-empty">还没有修订记录</div>
                ) : (
                  revisions.slice(0, 7).map((revision) => (
                    <Link
                      key={revision.id}
                      to={`/${org}/${repo}/assets?view=git&rev=${revision.number}`}
                      className="staging-version-item"
                    >
                      <span className="staging-version-num">r{revision.number}</span>
                      <span className="staging-version-main">
                        <b>{revision.message?.trim() || '（无提交说明）'}</b>
                        <span>
                          {authorNames.get(revision.authorId) ?? revision.authorId} ·{' '}
                          {formatTime(revision.createdAt)}
                        </span>
                      </span>
                      {revision.number === latest && (
                        <span className="staging-version-tag">主线</span>
                      )}
                    </Link>
                  ))
                )}
              </div>
            </section>

            <section className="staging-side-card staging-side-tips">
              <div className="staging-side-head">
                <span className="staging-side-title">使用提示</span>
              </div>
              <ul className="staging-tip-list">
                <li>暂存区按组织 / 仓库隔离，退出登录或刷新页面后以新会话重新开始。</li>
                <li>
                  可创建多个修改列表（changelist）分批整理；勾选素材可移动到其他修改列表或直接移除。
                </li>
                <li>ZIP 包会自动解压为多个素材，条目路径可直接编辑；也可只提交所选素材。</li>
                <li>版本管理与工作台共享主线修订，可点击右侧历史修订查看该版本。</li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </main>
  )
}
