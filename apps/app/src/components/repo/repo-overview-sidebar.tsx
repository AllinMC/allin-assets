import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Boxes, Lock, RefreshCw, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@allin-assets/api-client'
import { Badge, cn } from '@allin-assets/ui'
import { LocksDialog } from '@/components/repo/locks-dialog'
import { can } from '@/lib/permissions'

/**
 * 仓库概览侧栏：上下文工具面板
 * 展示仓库状态、待审批队列、文件锁与可直接操作的搜索 / 锁 / 刷新（不再重复主区标签导航）
 */
export function RepoOverviewSidebar({
  org,
  repo,
  repoName,
  onOpenSearch,
}: {
  org: string
  repo: string
  repoName: string
  onOpenSearch: () => void
}) {
  const queryClient = useQueryClient()
  const [locksOpen, setLocksOpen] = useState(false)

  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org, repo),
    enabled: !!org && !!repo,
  })
  const orgQuery = useQuery({
    queryKey: ['org', org],
    queryFn: () => api.org(org),
    enabled: !!org,
  })
  const submissionsQuery = useQuery({
    queryKey: ['submissions', org, repo],
    queryFn: () => api.submissions(org, repo),
    enabled: !!org && !!repo,
  })
  const locksQuery = useQuery({
    queryKey: ['locks', org, repo],
    queryFn: () => api.locks(org, repo),
    enabled: !!org && !!repo,
  })
  const membersQuery = useQuery({
    queryKey: ['members', org],
    queryFn: () => api.members(org),
    enabled: !!org,
  })
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me })

  const role = orgQuery.data?.role
  const latestRevision = repoQuery.data?.repo.latestRevision
  const pending = (submissionsQuery.data?.items ?? []).filter(
    (submission) => submission.status === 'in_review',
  )
  const locks = locksQuery.data?.items ?? []
  const members = membersQuery.data?.items ?? []
  const memberNames = new Map(members.map((member) => [member.userId, member.displayName]))
  const refreshing =
    repoQuery.isFetching ||
    orgQuery.isFetching ||
    submissionsQuery.isFetching ||
    locksQuery.isFetching ||
    membersQuery.isFetching

  const handleRefresh = () => {
    if (refreshing || !org || !repo) return
    void queryClient.invalidateQueries({ queryKey: ['repo', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['tree', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['commits', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['submissions', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['locks', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['org', org] })
    void queryClient.invalidateQueries({ queryKey: ['members', org] })
  }

  return (
    <>
      <div className="ds-side-scroll rp-side">
        <div className="rp-side-card">
          <span className="rp-side-card-icon">
            <Boxes size={16} />
          </span>
          <span className="rp-side-card-main">
            <b>{repoName || repo}</b>
            <span>
              /{org}/{repo}
            </span>
          </span>
          <Badge variant="outline" className="ide-rev-chip">
            r{repoQuery.isLoading ? '…' : (latestRevision ?? '—')}
          </Badge>
        </div>

        <div className="rp-side-stats" aria-label="仓库状态">
          <div>
            <b>{repoQuery.isLoading ? '…' : `r${latestRevision ?? '—'}`}</b>
            <span>最新修订</span>
          </div>
          <div>
            <b>{submissionsQuery.isLoading ? '…' : pending.length}</b>
            <span>待审批</span>
          </div>
          <div>
            <b>{locksQuery.isLoading ? '…' : locks.length}</b>
            <span>文件锁</span>
          </div>
        </div>

        <div className="rp-side-actions" aria-label="仓库快捷工具">
          <button type="button" className="rp-side-action" onClick={onOpenSearch}>
            <Search size={13} />
            <span>搜索素材</span>
            <kbd>⌘K</kbd>
          </button>
          <button type="button" className="rp-side-action" onClick={() => setLocksOpen(true)}>
            <Lock size={13} />
            <span>文件锁</span>
          </button>
          <button
            type="button"
            className="rp-side-action"
            onClick={handleRefresh}
            disabled={refreshing}
            title="刷新仓库、待审批与文件锁数据"
          >
            <RefreshCw size={13} className={cn(refreshing && 'rp-side-spin')} />
            <span>{refreshing ? '刷新中…' : '刷新'}</span>
          </button>
        </div>

        <section className="rp-side-section" aria-label="待审批提交">
          <div className="rp-side-section-head">
            <span>待审批</span>
            <span className="rp-side-count">
              {submissionsQuery.isLoading ? '…' : pending.length}
            </span>
          </div>
          {submissionsQuery.isLoading ? (
            <div className="rp-side-empty">正在加载待审批…</div>
          ) : pending.length === 0 ? (
            <div className="rp-side-empty">暂无待审批提交</div>
          ) : (
            <>
              {pending.slice(0, 4).map((submission) => (
                <Link
                  key={submission.id}
                  to={`/${org}/${repo}/assets?view=review&submission=${submission.id}`}
                  className="rp-side-pending"
                >
                  <span className="rp-side-pending-title">{submission.title}</span>
                  <span className="rp-side-pending-meta">
                    {memberNames.get(submission.authorId) ?? '成员'} · r{submission.baseRevision}
                  </span>
                </Link>
              ))}
              {pending.length > 4 && (
                <div className="rp-side-more">还有 {pending.length - 4} 项待审批</div>
              )}
            </>
          )}
        </section>

        <section className="rp-side-section" aria-label="生效中的文件锁">
          <div className="rp-side-section-head">
            <span>文件锁</span>
            <span className="rp-side-count">{locksQuery.isLoading ? '…' : locks.length}</span>
          </div>
          {locksQuery.isLoading ? (
            <div className="rp-side-empty">正在加载文件锁…</div>
          ) : locks.length === 0 ? (
            <div className="rp-side-empty">没有生效中的文件锁</div>
          ) : (
            <>
              {locks.slice(0, 3).map((lock) => (
                <div key={lock.id} className="rp-side-lock">
                  <Lock size={12} />
                  <span className="rp-side-lock-path" title={lock.path}>
                    {lock.path}
                  </span>
                </div>
              ))}
              {locks.length > 3 && (
                <div className="rp-side-more">还有 {locks.length - 3} 个文件锁</div>
              )}
            </>
          )}
        </section>
      </div>

      <LocksDialog
        open={locksOpen}
        onOpenChange={setLocksOpen}
        org={org}
        repo={repo}
        canWrite={role ? can(role, 'repo.write') : false}
        canForce={role ? can(role, 'lock.force') : false}
        currentUserId={meQuery.data?.user.id}
        memberNames={memberNames}
      />
    </>
  )
}
