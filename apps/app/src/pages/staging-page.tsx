import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, FileUp, FolderOpen, GitBranch, Plus, Upload, X } from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api } from '@allin-assets/api-client'
import { Badge, Button, Input, Label, Textarea, cn } from '@allin-assets/ui'
import { RepoBreadcrumb } from '@/components/repo/repo-breadcrumb'
import { ACTION_META, formatBytes, formatTime } from '@/lib/format'
import { can } from '@/lib/permissions'
import { staging, useStagingState } from '@/lib/staging'
import { importBrowserFiles } from '@/lib/staging-files'
import { submitStagedRows, validateStagedRows } from '@/lib/submission'

/**
 * 专用暂存区目录页：以独立目录形式管理多个暂存区、直接调整待提交素材，
 * 并在右侧带上主线版本管理与历史修订入口。
 */
export function StagingPage() {
  const { org = '', repo = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const stagingState = useStagingState()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)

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
  const rows = activeBatch?.rows ?? []
  const totalSize = rows.reduce((sum, row) => sum + row.file.size, 0)
  const totalStaged = batches.reduce((sum, batch) => sum + batch.rows.length, 0)

  const mutation = useMutation({
    mutationFn: () =>
      submitStagedRows({
        org,
        repo,
        title: title.trim(),
        description: description.trim() || undefined,
        latestRevision: latest,
        existingPaths,
        rows,
      }),
    onSuccess: () => {
      toast.success('已创建审批单，等待评审')
      if (activeBatch) staging.removeBatch(activeBatch.id)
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
    const { added, failed } = await importBrowserFiles(files)
    if (failed.length > 0) toast.error(`ZIP 解压失败：${failed.join('、')}`)
    if (added > 0) toast.success(`已加入暂存区：${added} 个素材`)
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

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canWrite) {
      toast.error('当前角色对仓库只读，无法提交')
      return
    }
    if (!title.trim()) {
      toast.error('请填写提交说明')
      return
    }
    const pathError = validateStagedRows(rows)
    if (pathError) {
      toast.error(pathError)
      return
    }
    mutation.mutate()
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
                  仓库专用暂存目录：上传的素材先留在当前浏览器会话的暂存区里，可创建多个暂存区分批整理、调整目标路径，确认后再提交为审批单。
                </p>
              </div>
              <div className="staging-page-stats">
                <Badge variant="outline">{batches.length} 个暂存区</Badge>
                <Badge variant="outline">{totalStaged} 项待提交</Badge>
                <Badge variant="outline">基线 r{latest}</Badge>
              </div>
            </div>

            {!canWrite && (
              <div className="staging-readonly-banner">
                当前角色对仓库只读，可查看暂存目录内容，但不能上传或提交。
              </div>
            )}

            <div className="staging-tabs staging-page-tabs" role="tablist" aria-label="暂存区切换">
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
                <Plus size={12} /> 新建暂存区
              </Button>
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
                {rows.length} 项 · {formatBytes(totalSize)}
              </span>
            </div>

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
                  <b>当前暂存区还是空的</b>
                  <span>
                    支持多选文件、整文件夹与 ZIP 自动解压，也可以把文件或压缩包直接拖到这里。
                  </span>
                </div>
              ) : (
                rows.map((row) => {
                  const action = existingPaths.has(row.path.trim()) ? 'modify' : 'add'
                  const sourceLabel =
                    row.source === 'zip' ? 'ZIP 解压' : row.source === 'folder' ? '文件夹' : '文件'
                  return (
                    <div key={row.id} className="staging-row staging-page-row">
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
                })
              )}
            </div>

            <form className="staging-submit" onSubmit={handleSubmit}>
              <div className="staging-submit-head">
                <b>提交当前暂存区</b>
                <span>
                  基于主线 r{latest}{' '}
                  创建审批单；已存在的路径会自动按“修改”提交，对象会在浏览器内计算 sha256
                  后按需上传。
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
                  {activeBatch?.name ?? '未选择暂存区'} · {rows.length} 项 ·{' '}
                  {formatBytes(totalSize)}
                </span>
                <Button type="submit" disabled={!canWrite || mutation.isPending}>
                  {mutation.isPending ? '上传中…' : '上传并提交'}
                </Button>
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
                <li>可创建多个暂存区分批整理，例如按目录或素材类型拆分。</li>
                <li>ZIP 包会自动解压为多个暂存项，条目路径可直接编辑或移除。</li>
                <li>版本管理与工作台共享主线修订，可点击右侧历史修订查看该版本。</li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </main>
  )
}
