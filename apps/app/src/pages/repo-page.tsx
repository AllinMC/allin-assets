import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Box,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  File as FileIcon,
  FileImage,
  FileText,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  Inbox,
  Info,
  Music,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, ApiError, objectUrl, type DiffEntry } from '@allin-assets/api-client'
import {
  Badge,
  Button,
  cn,
  EditorTabs,
  PropertyList,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SideStripe,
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
import { NewSubmissionDialog } from '@/components/new-submission-dialog'
import { RepoChangesPanel } from '@/components/repo/repo-changes-panel'
import { RepoCommitView } from '@/components/repo/repo-commit-view'
import { RepoFileTree } from '@/components/repo/repo-file-tree'
import { RepoFilesView } from '@/components/repo/repo-files-view'
import { RepoGitLog } from '@/components/repo/repo-git-log'
import { RepoReviewQueue } from '@/components/repo/repo-review-queue'
import { RepoReviewView } from '@/components/repo/repo-review-view'

type View = 'files' | 'review' | 'git'

function FileKindIcon({ path, size = 20 }: { path: string; size?: number }) {
  const kind = previewKind(path)
  if (kind === 'image') return <FileImage size={size} />
  if (kind === 'audio') return <Music size={size} />
  if (kind === 'model') return <Box size={size} />
  if (isTextPath(path)) return <FileText size={size} />
  return <FileIcon size={size} />
}

function typeLabel(path: string): string {
  const kind = previewKind(path)
  if (kind === 'image') return '图片'
  if (kind === 'audio') return '音频'
  if (kind === 'model') return 'Blockbench 模型'
  return isTextPath(path) ? '文本' : '其他'
}

/** 仓库工作台：IDEA 式布局（左侧工具窗口 + 中央编辑区 + 右侧属性 + 底部变更） */
export function RepoPage() {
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

  // 解析 URL 上的视图状态（可用来自 Search Everywhere 的深链）
  const viewParam = searchParams.get('view')
  const view: View = viewParam === 'review' || viewParam === 'git' ? viewParam : 'files'
  const revParamRaw = searchParams.get('rev')
  const revParam = revParamRaw ? Number(revParamRaw) : undefined
  const fileParam = searchParams.get('file')
  const commitParamRaw = searchParams.get('commit')
  const commitParam = commitParamRaw ? Number(commitParamRaw) : undefined
  const submissionParam = searchParams.get('submission')

  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const viewRev = revParam && revParam > 0 && revParam <= latest ? revParam : latest
  const selectedCommit =
    commitParam && commitParam >= 1 && commitParam <= latest ? commitParam : latest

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
  const commit = revisions.find((item) => item.number === selectedCommit) ?? revisions[0] ?? null

  const submissions = submissionsQuery.data?.items ?? []
  const selectedSubmissionId =
    submissionParam && submissions.some((item) => item.id === submissionParam)
      ? submissionParam
      : (submissions[0]?.id ?? null)
  const submissionDetailQuery = useQuery({
    queryKey: ['submission', orgSlug, repoSlug, selectedSubmissionId],
    queryFn: () => api.submission(orgSlug, repoSlug, selectedSubmissionId ?? ''),
    enabled: view === 'review' && !!selectedSubmissionId,
  })

  const diffTo = view === 'git' ? selectedCommit : viewRev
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

  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [bottomOpen, setBottomOpen] = useState(true)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [diffPath, setDiffPath] = useState<string | null>(null)

  // 切换提交/视图时重置在对比中选中的文件
  useEffect(() => {
    setDiffPath(null)
  }, [selectedCommit, view])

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
  const orgName = orgQuery.data.org.name
  const role = orgQuery.data.role
  const canWrite = can(role, 'repo.write')
  const canReview = can(role, 'submission.review')
  const authorNames = new Map(
    (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
  )
  const pendingCount = submissions.filter((item) => item.status === 'in_review').length

  const entries = view === 'files' ? (treeQuery.data?.entries ?? []) : []
  const selectedEntry = entries.find((entry) => entry.path === fileParam) ?? entries[0] ?? null
  const selectedEntryPath = selectedEntry?.path ?? null
  const selectedStatus = selectedEntry ? statusByPath.get(selectedEntry.path) : undefined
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
    setLeftOpen(true)
  }

  const openCommit = (number: number) => {
    updateParams({ view: 'git', commit: number === latest ? null : number })
  }

  const openSubmission = (id: string) => {
    updateParams({ view: 'review', submission: id })
  }

  const handleSubmitted = () => {
    void queryClient.invalidateQueries({ queryKey: ['submissions', orgSlug, repoSlug] })
    void queryClient.invalidateQueries({ queryKey: ['repo', orgSlug, repoSlug] })
    updateParams({ view: 'review' })
  }

  const onPickChange = (entry: DiffEntry) => {
    if (view === 'git') {
      setDiffPath(entry.path)
      return
    }
    if (entry.after) {
      updateParams({ view: null, file: entry.path })
    } else {
      openCommit(viewRev)
    }
  }

  const copyPath = async () => {
    if (!selectedEntry) return
    try {
      await navigator.clipboard.writeText(selectedEntry.path)
      toast.success('已复制路径')
    } catch {
      toast.error('复制失败')
    }
  }

  const revisionNumbers = [
    ...new Set([...revisions.map((item) => item.number), ...(latest > 0 ? [latest] : [])]),
  ].sort((a, b) => b - a)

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

  const panelSubmission = detail?.submission ?? selectedSubmission

  return (
    <>
      <SideStripe
        side="left"
        items={[
          {
            key: 'files',
            icon: <FolderGit2 size={14} />,
            label: '项目（文件浏览）',
            active: view === 'files',
            onSelect: () => openView('files'),
          },
          {
            key: 'review',
            icon: <Inbox size={14} />,
            label: '提交与审批',
            active: view === 'review',
            onSelect: () => openView('review'),
          },
          {
            key: 'git',
            icon: <GitBranch size={14} />,
            label: '版本控制',
            active: view === 'git',
            onSelect: () => openView('git'),
          },
        ]}
      />

      {leftOpen && (
        <ToolWindow
          side="left"
          title={view === 'files' ? '项目' : view === 'review' ? '提交与审批' : '版本控制'}
          actions={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="隐藏工具窗口"
              onClick={() => setLeftOpen(false)}
            >
              <X size={12} />
            </Button>
          }
        >
          {view === 'files' && (
            <RepoFileTree
              entries={entries}
              selectedPath={selectedEntryPath}
              statusByPath={statusByPath}
              onSelect={(path) => updateParams({ view: null, file: path })}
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

      <main className="ide-center">
        <EditorTabs
          value={view}
          onValueChange={(value) => openView(value as View)}
          items={[
            {
              value: 'files',
              icon: selectedEntry ? (
                <FileKindIcon path={selectedEntry.path} size={13} />
              ) : (
                <FolderGit2 size={13} />
              ),
              label: selectedEntry ? selectedEntry.path.split('/').pop() : '文件浏览',
              status:
                selectedStatus && selectedEntry ? (
                  <span
                    className={`ide-st-${selectedStatus === 'add' ? 'A' : selectedStatus === 'modify' ? 'M' : 'D'}`}
                  >
                    {ACTION_META[selectedStatus].letter}
                  </span>
                ) : undefined,
            },
            {
              value: 'review',
              icon: <Inbox size={13} />,
              label: '提交与审批',
              badge:
                pendingCount > 0 ? (
                  <Badge variant="outline" className="ide-chip pending">
                    {pendingCount}
                  </Badge>
                ) : undefined,
            },
            {
              value: 'git',
              icon: <GitBranch size={13} />,
              label: `提交 r${selectedCommit}`,
            },
          ]}
        />

        <div className="ide-navbar">
          <div className="ide-crumbs">
            <Link to={`/o/${orgSlug}`}>{orgName}</Link>
            <span className="csep">›</span>
            <Link to={`/o/${orgSlug}/r/${repoSlug}`}>{repo.name}</Link>
            {view === 'files' && (
              <>
                <span className="csep">›</span>
                <span>r{viewRev}</span>
                {selectedEntry && (
                  <>
                    <span className="csep">›</span>
                    <b>{selectedEntry.path}</b>
                  </>
                )}
              </>
            )}
            {view === 'review' && (
              <>
                <span className="csep">›</span>
                <b>{selectedSubmission?.title ?? '提交与审批'}</b>
              </>
            )}
            {view === 'git' && (
              <>
                <span className="csep">›</span>
                <b>提交 r{selectedCommit}</b>
                {selectedChange && (
                  <>
                    <span className="csep">›</span>
                    <b>{selectedChange.path}</b>
                  </>
                )}
              </>
            )}
          </div>
          <div className="ide-grow" />
          {view === 'files' && latest > 0 && (
            <>
              <Select
                value={String(viewRev)}
                onValueChange={(value) =>
                  updateParams({
                    rev: Number(value) === latest ? null : Number(value),
                    file: null,
                  })
                }
              >
                <SelectTrigger className="h-6 w-[86px] text-[11px]" aria-label="选择修订">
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
              {canWrite && (
                <Button size="xs" onClick={() => setUploadOpen(true)}>
                  <Upload size={12} /> 上传并提交
                </Button>
              )}
            </>
          )}
          {view === 'review' && (
            <Button variant="outline" size="xs" onClick={() => void submissionsQuery.refetch()}>
              <RefreshCw size={12} /> 刷新
            </Button>
          )}
          {view === 'git' && commit && (
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                updateParams({
                  view: null,
                  rev: commit.number === latest ? null : commit.number,
                  file: null,
                })
              }
            >
              <FolderGit2 size={12} /> 查看此版本文件
            </Button>
          )}
        </div>

        <div className="ide-editor">
          {view === 'files' &&
            (latest === 0 ? (
              <div className="ide-diff-empty" style={{ gap: 8 }}>
                <Upload size={22} />
                <div>仓库还没有修订</div>
                <div className="ide-hint" style={{ maxWidth: 360 }}>
                  上传文件并提交第一张审批单；评审通过并合并后，会生成 r1 并在这里浏览。
                </div>
                {canWrite && (
                  <Button onClick={() => setUploadOpen(true)}>
                    <Upload size={12} /> 上传并提交
                  </Button>
                )}
              </div>
            ) : (
              <RepoFilesView
                org={orgSlug}
                repo={repoSlug}
                entry={selectedEntry}
                rev={viewRev}
                status={selectedStatus}
              />
            ))}

          {view === 'review' &&
            (submissionDetailQuery.isLoading ? (
              <div className="ide-diff-empty">正在加载审批单…</div>
            ) : submissionDetailQuery.isError ? (
              <div className="ide-diff-empty">
                加载失败：{(submissionDetailQuery.error as Error).message}
              </div>
            ) : detail ? (
              <RepoReviewView
                key={detail.submission.id}
                org={orgSlug}
                repo={repoSlug}
                detail={detail}
                canReview={canReview}
                memberNames={authorNames}
              />
            ) : (
              <div className="ide-diff-empty">在左侧选择审批单查看详情</div>
            ))}

          {view === 'git' &&
            (commit ? (
              <RepoCommitView
                org={orgSlug}
                repo={repoSlug}
                commit={commit}
                authorName={authorNames.get(commit.authorId) ?? commit.authorId.slice(0, 8)}
                entries={diffEntries}
                selected={selectedChange}
              />
            ) : (
              <div className="ide-diff-empty">还没有修订</div>
            ))}
        </div>

        {/* 底部工具窗口（变更文件列表） */}
        {view !== 'review' && (
          <section className="ide-bottom">
            <div className="ide-bottom-bar">
              <span className="ide-btab on" style={{ cursor: 'default' }}>
                <GitCommitHorizontal size={12} /> 变更{' '}
                <span className="cnt">{diffEntries.length}</span>
              </span>
              <span className="ide-grow" />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setBottomOpen((open) => !open)}
                aria-label={bottomOpen ? '收起变更面板' : '展开变更面板'}
              >
                {bottomOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              </Button>
            </div>
            {bottomOpen && (
              <div className="ide-bottom-body">
                <RepoChangesPanel
                  entries={diffEntries}
                  selectedPath={view === 'git' ? (selectedChange?.path ?? null) : selectedEntryPath}
                  onPick={onPickChange}
                />
              </div>
            )}
          </section>
        )}
      </main>

      {rightOpen && (
        <ToolWindow
          side="right"
          title={view === 'files' ? '属性' : view === 'review' ? '审批详情' : '提交详情'}
          actions={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="隐藏属性面板"
              onClick={() => setRightOpen(false)}
            >
              <X size={12} />
            </Button>
          }
        >
          {view === 'files' && selectedEntry && (
            <div className="ide-props">
              <div className="ide-prop-thumb ide-checker">
                <div style={{ color: 'var(--ide-link)' }}>
                  <FileKindIcon path={selectedEntry.path} size={34} />
                </div>
              </div>
              <PropertyList
                items={[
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
                  onClick={() => void copyPath()}
                >
                  <Copy size={12} /> 复制路径
                </Button>
              </div>
            </div>
          )}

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
              <div className="ide-tw-btns">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    updateParams({
                      view: null,
                      rev: commit.number === latest ? null : commit.number,
                      file: null,
                    })
                  }
                >
                  <FolderGit2 size={12} /> 查看此版本文件
                </Button>
              </div>
            </div>
          )}
        </ToolWindow>
      )}

      <SideStripe
        side="right"
        items={[
          {
            key: 'props',
            icon: <Info size={14} />,
            label: rightOpen ? '隐藏属性面板' : '显示属性面板',
            active: rightOpen,
            onSelect: () => setRightOpen((open) => !open),
          },
        ]}
      />

      {canWrite && (
        <NewSubmissionDialog
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          org={orgSlug}
          repo={repoSlug}
          latestRevision={latest}
          existingPaths={existingPaths}
          onCreated={handleSubmitted}
        />
      )}
    </>
  )
}
