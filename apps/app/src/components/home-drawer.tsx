import { prefetchRepo, repoHref } from '@/lib/repo-navigation'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Boxes, FolderKanban, GitPullRequest, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@allin-assets/api-client'
import { DockPane } from '@/components/studio/workbench'

import { RepoGlyph } from './studio/release-feed'
export function HomeDrawer({
  orgSlug,
  activeOrgSlug,
  selectedRepo,
  canCreateRepo,
  onCreateRepo,
}: {
  orgSlug: string | undefined
  activeOrgSlug: string
  selectedRepo?: string
  canCreateRepo: boolean
  onCreateRepo: () => void
}) {
  const client = useQueryClient()
  const currentSlug = orgSlug || activeOrgSlug || null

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
      <DockPane id="repositories" title="素材仓库">
        <div className="ds-side-scroll gh-drawer">
          <div className="gh-drawer-empty-state">
            <FolderKanban size={22} />
            <b>还没有组织</b>
            <span>创建组织后，仓库与待审批会出现在这里。</span>
          </div>
        </div>
      </DockPane>
    )
  }

  return (
    <>
      <DockPane id="repositories" title={'素材仓库 ' + repos.length}>
        <div className="ds-side-scroll gh-drawer">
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
              <Link className="gh-drawer-link-btn" to={'/' + currentSlug + '?tab=repositories'}>
                全部仓库 · {reposQuery.isLoading ? '…' : repos.length}
              </Link>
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
                  <div
                    className="gh-drawer-repo-card"
                    key={repo.id}
                    data-selected={repo.slug === selectedRepo}
                    onPointerEnter={() => prefetchRepo(client, currentSlug, repo)}
                    onFocus={() => prefetchRepo(client, currentSlug, repo)}
                  >
                    <Link
                      aria-current={selectedRepo === repo.slug ? 'page' : undefined}
                      to={repoHref(client, currentSlug, repo.slug, 'overview')}
                      className="gh-drawer-repo-main"
                      title={`打开仓库 ${repo.name}`}
                    >
                      <RepoGlyph name={repo.name} />
                      <span className="gh-drawer-repo-text">
                        <b>{repo.name}</b>
                        <span>{repo.slug}</span>
                      </span>
                    </Link>
                    <Link
                      to={repoHref(client, currentSlug, repo.slug, 'workspace')}
                      className="gh-drawer-repo-work"
                      aria-label={`进入 ${repo.name} 工作台`}
                      title="进入工作台"
                    >
                      文件
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DockPane>
      {!selectedRepo && (
        <DockPane id="pending" title={'待审批 ' + pending.length}>
          <div className="ds-side-scroll gh-drawer">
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
          </div>
        </DockPane>
      )}
    </>
  )
}
