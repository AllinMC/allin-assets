import { useQueries, useQuery } from '@tanstack/react-query'
import { Boxes, FolderKanban, GitPullRequest, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'

function letterOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?'
}

type DrawerMode = 'repos' | 'pending'

/**
 * 首页 / 组织首页抽屉：两段式原位收件箱
 * 【仓库】可筛选仓库列表（主点击进仓库，行尾直达工作台；可新建仓库）
 * 【待审批】聚合当前组织各仓库的待审批提交，点击进入对应评审
 */
export function HomeDrawer({
  orgSlug,
  activeOrgSlug,
  canCreateRepo,
  onCreateRepo,
}: {
  orgSlug: string | undefined
  activeOrgSlug: string
  canCreateRepo: boolean
  onCreateRepo: () => void
}) {
  const currentSlug = orgSlug || activeOrgSlug || null
  const [mode, setMode] = useState<DrawerMode>('repos')
  const [repoQuery, setRepoQuery] = useState('')

  const reposQuery = useQuery({
    queryKey: ['repos', currentSlug ?? ''],
    queryFn: () => api.repos(currentSlug ?? ''),
    enabled: !!currentSlug,
  })
  const repos = reposQuery.data?.items ?? []

  const submissionQueries = useQueries({
    queries: repos.map((repo) => ({
      queryKey: ['submissions', currentSlug, repo.slug],
      queryFn: () => api.submissions(currentSlug ?? '', repo.slug),
      enabled: !!currentSlug && !!repo.slug,
    })),
  })
  const pending = repos.flatMap((repo, index) =>
    (submissionQueries[index]?.data?.items ?? [])
      .filter((submission) => submission.status === 'in_review')
      .map((submission) => ({ submission, repoName: repo.name, repoSlug: repo.slug })),
  )
  const pendingLoading =
    reposQuery.isLoading || (repos.length > 0 && submissionQueries.some((query) => query.isLoading))

  const normalized = repoQuery.trim().toLowerCase()
  const visibleRepos = normalized
    ? repos.filter((repo) => `${repo.name} ${repo.slug}`.toLowerCase().includes(normalized))
    : repos

  if (!currentSlug) {
    return (
      <div className="ds-side-scroll gh-drawer">
        <div className="gh-drawer-empty-state">
          <FolderKanban size={22} />
          <b>还没有组织</b>
          <span>创建组织后，仓库与待审批会出现在这里。</span>
        </div>
      </div>
    )
  }

  const reposActive = mode === 'repos'

  return (
    <div className="ds-side-scroll gh-drawer">
      <div className="gh-drawer-seg" role="tablist" aria-label="组织抽屉视图">
        <button
          type="button"
          role="tab"
          aria-selected={reposActive}
          className={cn('gh-drawer-seg-btn', reposActive && 'active')}
          onClick={() => setMode('repos')}
        >
          仓库 <span>{reposQuery.isLoading ? '…' : repos.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!reposActive}
          className={cn('gh-drawer-seg-btn', !reposActive && 'active')}
          onClick={() => setMode('pending')}
        >
          待审批 <span>{pendingLoading ? '…' : pending.length}</span>
        </button>
      </div>

      {reposActive ? (
        <div className="gh-drawer-pane" role="tabpanel" aria-label="仓库列表">
          <label className="gh-drawer-filter">
            <Search size={13} />
            <input
              value={repoQuery}
              onChange={(event) => setRepoQuery(event.target.value)}
              placeholder="筛选仓库…"
              aria-label="筛选仓库"
            />
          </label>
          <div className="gh-drawer-list-head">
            <span>全部仓库 · {reposQuery.isLoading ? '…' : repos.length}</span>
            {canCreateRepo && (
              <button type="button" className="gh-drawer-link-btn" onClick={onCreateRepo}>
                ＋ 新建仓库
              </button>
            )}
          </div>

          {reposQuery.isLoading ? (
            <div className="gh-drawer-loading">正在加载仓库…</div>
          ) : visibleRepos.length === 0 ? (
            <div className="gh-drawer-empty-state">
              <Boxes size={22} />
              <b>{repos.length === 0 ? '这个组织还没有仓库' : '没有匹配的仓库'}</b>
              <span>
                {repos.length === 0
                  ? canCreateRepo
                    ? '创建仓库后，素材与修订会出现在这里。'
                    : '请联系组织管理员创建仓库。'
                  : '换一个关键词试试。'}
              </span>
              {repos.length === 0 && canCreateRepo && (
                <button type="button" className="gh-drawer-empty-action" onClick={onCreateRepo}>
                  ＋ 新建仓库
                </button>
              )}
            </div>
          ) : (
            <div className="gh-drawer-repo-list">
              {visibleRepos.map((repo) => (
                <div className="gh-drawer-repo-card" key={repo.id}>
                  <Link
                    to={`/${currentSlug}/${repo.slug}`}
                    className="gh-drawer-repo-main"
                    title={`打开仓库 ${repo.name}`}
                  >
                    <span className="gh-drawer-repo-icon" aria-hidden="true">
                      {letterOf(repo.name)}
                    </span>
                    <span className="gh-drawer-repo-text">
                      <b>{repo.name}</b>
                      <span>
                        /{currentSlug}/{repo.slug} · 最新修订 r{repo.latestRevision}
                      </span>
                    </span>
                  </Link>
                  <Link
                    to={`/${currentSlug}/${repo.slug}/assets`}
                    className="gh-drawer-repo-work"
                    aria-label={`进入 ${repo.name} 工作台`}
                    title="进入工作台"
                  >
                    工作台 ›
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="gh-drawer-pane" role="tabpanel" aria-label="待审批提交">
          {pendingLoading ? (
            <div className="gh-drawer-loading">正在汇总待审批…</div>
          ) : pending.length === 0 ? (
            <div className="gh-drawer-empty-state">
              <GitPullRequest size={22} />
              <b>当前没有待审批提交</b>
              <span>成员提交后会出现在这里。</span>
            </div>
          ) : (
            <div className="gh-drawer-pending-list">
              {pending.map(({ submission, repoName, repoSlug }) => (
                <Link
                  key={submission.id}
                  to={`/${currentSlug}/${repoSlug}/assets?view=review&submission=${submission.id}`}
                  className="gh-drawer-pending-card"
                  aria-label={`去评审 ${submission.title}`}
                >
                  <span className="gh-drawer-pending-text">
                    <b>{submission.title}</b>
                    <span>
                      {repoName} · r{submission.baseRevision}
                    </span>
                  </span>
                  <span className="gh-drawer-row-action">去评审 ›</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
