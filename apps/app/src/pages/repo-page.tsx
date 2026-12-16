import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowUp,
  Copy,
  Download,
  FolderOpen,
  GitBranch,
  History,
  Inbox,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Upload,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, ApiError, objectUrl, type TreeEntry } from '@allin-assets/api-client'
import {
  Badge,
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  PropertyList,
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
import {
  ACTION_META,
  formatBytes,
  formatTime,
  isTextPath,
  previewKind,
  STATUS_META,
} from '@/lib/format'
import { can } from '@/lib/permissions'
import { useIsMobile } from '@/lib/use-media-query'
import { NewSubmissionDialog } from '@/components/new-submission-dialog'
import { FilePreview } from '@/components/repo/file-preview'
import { RepoCommitView } from '@/components/repo/repo-commit-view'
import { RepoFileTree } from '@/components/repo/repo-file-tree'
import { RepoFileGrid, type RepoFolderEntry } from '@/components/repo/repo-files-view'
import { RepoGitLog } from '@/components/repo/repo-git-log'
import { RepoReviewQueue } from '@/components/repo/repo-review-queue'
import { RepoReviewView } from '@/components/repo/repo-review-view'

type View = 'files' | 'review' | 'git'

function dirname(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

function typeLabel(path: string): string {
  const kind = previewKind(path)
  if (kind === 'image') return '图片'
  if (kind === 'audio') return '音频'
  if (kind === 'model') return 'Blockbench 模型'
  return isTextPath(path) ? '文本' : '其他'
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

/** 仓库工作台：资源管理器式布局（目录树 / 文件网格 / 详细信息 + 提交与审批 + 版本控制） */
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

  const revisions = commitsQuery.data?.items ?? []
  const commit = selectedCommit
    ? (revisions.find((item) => item.number === selectedCommit) ?? revisions[0] ?? null)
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
  const diffEntries = diffQuery.data?.entries ?? []

  const statusByPath = useMemo(
    () => new Map(diffEntries.map((entry) => [entry.path, entry.action])),
    [diffEntries],
  )

  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [viewerPath, setViewerPath] = useState<string | null>(null)
  const [diffPath, setDiffPath] = useState<string | null>(null)

  // 切换提交 / 视图时重置在对比中选中的文件
  useEffect(() => {
    setDiffPath(null)
  }, [selectedCommit, view])
  // 关闭移动端查看器
  useEffect(() => {
    if (!isMobile) setViewerPath(null)
  }, [isMobile])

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
              <Link to={`/o/${orgSlug}`} style={{ color: 'var(--ide-link)' }}>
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
  const authorNames = new Map(
    (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
  )
  const pendingCount = submissions.filter((item) => item.status === 'in_review').length

  const entries = treeQuery.data?.entries ?? []
  const dir = dirParam || (fileParam ? dirname(fileParam) : '')
  const listing = buildListing(entries, dir)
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

  const openView = (next: View) => {
    updateParams({ view: next === 'files' ? null : next })
  }

  const openFolder = (path: string) => {
    updateParams({ view: null, dir: path || null, file: null })
  }

  const openFile = (path: string) => {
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

  const statusLeft =
    view === 'files' ? (
      <>
        <StatusBarItem>
          {listing.folders.length} 个文件夹 · {listing.files.length} 个文件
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

      <div className="ide-commandbar">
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
            onValueChange={(value) =>
              updateParams({
                rev: Number(value) === latest ? null : Number(value),
                dir: null,
                file: null,
              })
            }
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
        {!isMobile && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label={sidebarOpen ? '隐藏侧栏' : '显示侧栏'}
              aria-pressed={sidebarOpen}
            >
              <PanelLeft size={15} />
            </Button>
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
          </>
        )}
        {canWrite && (
          <Button size="sm" onClick={() => setUploadOpen(true)}>
            <Upload size={14} /> 上传
          </Button>
        )}
      </div>

      {view === 'files' && (
        <div className="ide-addressbar">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={goUp}
            disabled={!dir}
            aria-label="上一级文件夹"
          >
            <ArrowUp size={14} />
          </Button>
          <div className="ide-crumbs">
            <Link to={`/o/${orgSlug}/r/${repoSlug}`}>{repo.name}</Link>
            {dir
              .split('/')
              .filter(Boolean)
              .map((segment, index, parts) => {
                const partial = parts.slice(0, index + 1).join('/')
                return (
                  <span key={partial} style={{ display: 'contents' }}>
                    <span className="csep">›</span>
                    <Link to={`/o/${orgSlug}/r/${repoSlug}?dir=${encodeURIComponent(partial)}`}>
                      {segment}
                    </Link>
                  </span>
                )
              })}
            {selectedEntry && (
              <>
                <span className="csep">›</span>
                <b>{selectedEntry.path.split('/').pop()}</b>
              </>
            )}
          </div>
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

      <div className="ide-explorer">
        {!isMobile && sidebarOpen && (
          <ToolWindow
            side="left"
            title={view === 'files' ? '目录' : view === 'review' ? '提交与审批' : '版本控制'}
          >
            {view === 'files' && (
              <RepoFileTree
                entries={entries}
                selectedPath={selectedEntry?.path ?? null}
                selectedDir={dir}
                statusByPath={statusByPath}
                rootName={repo.name}
                onSelectFile={openFile}
                onSelectDir={openFolder}
              />
            )}
            {view === 'review' && (
              <RepoReviewQueue
                submissions={submissions}
                selectedId={selectedSubmissionId}
                authorNames={authorNames}
                onSelect={openSubmission}
              />
            )}
            {view === 'git' && (
              <RepoGitLog
                revisions={revisions}
                latestRevision={latest}
                selectedCommit={selectedCommit}
                authorNames={authorNames}
                onSelect={openCommit}
              />
            )}
          </ToolWindow>
        )}

        <div className="ide-explorer-main">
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
            ) : (
              <div className="ide-file-grid-wrap">
                <RepoFileGrid
                  org={orgSlug}
                  repo={repoSlug}
                  folders={listing.folders}
                  files={listing.files}
                  selectedPath={selectedEntry?.path ?? null}
                  statusByPath={statusByPath}
                  onOpenFolder={openFolder}
                  onSelectFile={openFile}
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
                      {
                        label: '名称',
                        value: selectedEntry.path.split('/').pop() ?? selectedEntry.path,
                      },
                      { label: '路径', value: selectedEntry.path },
                      { label: '类型', value: typeLabel(selectedEntry.path) },
                      { label: '大小', value: formatBytes(selectedEntry.size) },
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
                        download={selectedEntry.path.split('/').pop()}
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
              <span className="ide-viewer-name">{viewerEntry.path.split('/').pop()}</span>
              <Button variant="ghost" size="icon-sm" asChild>
                <a
                  href={objectUrl(orgSlug, repoSlug, viewerEntry.sha256)}
                  download={viewerEntry.path.split('/').pop()}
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
                  { label: '类型', value: typeLabel(viewerEntry.path) },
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
