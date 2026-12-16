import { useQuery } from '@tanstack/react-query'
import { Boxes, GitPullRequest, Lock, LockOpen } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'
import { LocksDialog } from '@/components/repo/locks-dialog'
import { formatTime } from '@/lib/format'
import { can } from '@/lib/permissions'

type DrawerMode = 'pending' | 'locks'

/**
 * 仓库概览抽屉：两段式待办收件箱
 * 【待审批】本仓库待审批提交，点击进入对应评审
 * 【文件锁】生效中的路径锁 + 「管理文件锁」弹窗入口
 */
export function RepoOverviewSidebar({
  org,
  repo,
  repoName,
}: {
  org: string
  repo: string
  repoName: string
}) {
  const [mode, setMode] = useState<DrawerMode>('pending')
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
  const orgName = orgQuery.data?.org.name ?? org
  const latestRevision = repoQuery.data?.repo.latestRevision
  const pending = (submissionsQuery.data?.items ?? []).filter(
    (submission) => submission.status === 'in_review',
  )
  const locks = locksQuery.data?.items ?? []
  const memberNames = new Map(
    (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
  )

  const pendingActive = mode === 'pending'

  return (
    <>
      <div className="ds-side-scroll rp-side">
        <div className="rp-context" title={`/${orgName} / ${repoName || repo}`}>
          <Boxes size={13} />
          <span>
            /{orgName} / {repoName || repo} · r{repoQuery.isLoading ? '…' : (latestRevision ?? '—')}
          </span>
        </div>

        <div className="rp-seg" role="tablist" aria-label="仓库抽屉视图">
          <button
            type="button"
            role="tab"
            aria-selected={pendingActive}
            className={cn('rp-seg-btn', pendingActive && 'active')}
            onClick={() => setMode('pending')}
          >
            待审批 <span>{submissionsQuery.isLoading ? '…' : pending.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!pendingActive}
            className={cn('rp-seg-btn', !pendingActive && 'active')}
            onClick={() => setMode('locks')}
          >
            文件锁 <span>{locksQuery.isLoading ? '…' : locks.length}</span>
          </button>
        </div>

        {pendingActive ? (
          <div className="rp-pane" role="tabpanel" aria-label="待审批提交">
            {submissionsQuery.isLoading ? (
              <div className="gh-drawer-loading">正在加载待审批…</div>
            ) : pending.length === 0 ? (
              <div className="gh-drawer-empty-state">
                <GitPullRequest size={22} />
                <b>当前没有待审批提交</b>
                <span>提交后会出现在这里。</span>
              </div>
            ) : (
              <div className="rp-card-list">
                {pending.map((submission) => (
                  <Link
                    key={submission.id}
                    to={`/${org}/${repo}/assets?view=review&submission=${submission.id}`}
                    className="gh-drawer-pending-card"
                    aria-label={`去评审 ${submission.title}`}
                  >
                    <span className="gh-drawer-pending-text">
                      <b>{submission.title}</b>
                      <span>
                        {memberNames.get(submission.authorId) ?? '成员'} · r
                        {submission.baseRevision}
                      </span>
                    </span>
                    <span className="gh-drawer-row-action">去评审 ›</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="rp-pane" role="tabpanel" aria-label="文件锁">
            <button type="button" className="rp-manage-btn" onClick={() => setLocksOpen(true)}>
              <Lock size={13} />
              <span>管理文件锁</span>
            </button>
            {locksQuery.isLoading ? (
              <div className="gh-drawer-loading">正在加载文件锁…</div>
            ) : locks.length === 0 ? (
              <div className="gh-drawer-empty-state">
                <LockOpen size={22} />
                <b>当前没有生效的文件锁</b>
                <span>可添加路径级独占锁，避免并发修改。</span>
              </div>
            ) : (
              <div className="rp-card-list">
                {locks.map((lock) => (
                  <div className="rp-lock-card" key={lock.id}>
                    <span className="rp-lock-icon">
                      <Lock size={13} />
                    </span>
                    <span className="rp-lock-text">
                      <b>{lock.path}</b>
                      <span>到期 {formatTime(lock.expiresAt)}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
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
