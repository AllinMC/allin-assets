import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderKanban, KeyRound, RefreshCw, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@allin-assets/api-client'
import { Badge, cn } from '@allin-assets/ui'
import { formatBytes } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'

function letterOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?'
}

function quotaText(value: number | null | undefined): string {
  if (value === undefined) return '—'
  if (value === null) return '不限'
  return formatBytes(value)
}

/**
 * 首页 / 组织首页抽屉：上下文工具面板
 * 展示组织状态、待审批队列、可直接操作的快捷工具与可搜索常用仓库（不与页面标签重复导航）
 */
export function HomeDrawer({
  orgSlug,
  activeOrgSlug,
  onOpenSearch,
  onOpenTokens,
}: {
  orgSlug: string | undefined
  activeOrgSlug: string
  onOpenSearch: () => void
  onOpenTokens: () => void
}) {
  const queryClient = useQueryClient()
  const currentSlug = orgSlug ?? activeOrgSlug ?? null
  const [repoSearchOpen, setRepoSearchOpen] = useState(false)
  const [repoQuery, setRepoQuery] = useState('')

  const orgQuery = useQuery({
    queryKey: ['org', currentSlug ?? ''],
    queryFn: () => api.org(currentSlug ?? ''),
    enabled: !!currentSlug,
  })
  const reposQuery = useQuery({
    queryKey: ['repos', currentSlug ?? ''],
    queryFn: () => api.repos(currentSlug ?? ''),
    enabled: !!currentSlug,
  })
  const membersQuery = useQuery({
    queryKey: ['members', currentSlug ?? ''],
    queryFn: () => api.members(currentSlug ?? ''),
    enabled: !!currentSlug,
  })

  const orgInfo = orgQuery.data?.org
  const role = orgQuery.data?.role
  const repos = reposQuery.data?.items ?? []
  const members = membersQuery.data?.items ?? []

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
  const pendingLoading = repos.length > 0 && submissionQueries.some((query) => query.isLoading)
  const refreshing =
    orgQuery.isFetching ||
    reposQuery.isFetching ||
    membersQuery.isFetching ||
    submissionQueries.some((query) => query.isFetching)

  const normalized = repoQuery.trim().toLowerCase()
  const visibleRepos = normalized
    ? repos.filter((repo) => `${repo.name} ${repo.slug}`.toLowerCase().includes(normalized))
    : repos

  const toggleRepoSearch = () => {
    const next = !repoSearchOpen
    setRepoSearchOpen(next)
    if (!next) setRepoQuery('')
  }

  const handleRefresh = () => {
    if (!currentSlug || refreshing) return
    void queryClient.invalidateQueries({ queryKey: ['org', currentSlug] })
    void queryClient.invalidateQueries({ queryKey: ['repos', currentSlug] })
    void queryClient.invalidateQueries({ queryKey: ['members', currentSlug] })
    void queryClient.invalidateQueries({ queryKey: ['submissions', currentSlug] })
    void queryClient.invalidateQueries({ queryKey: ['locks', currentSlug] })
  }

  return (
    <div className="ds-side-scroll gh-drawer">
      {currentSlug ? (
        <section className="gh-drawer-card" aria-label="组织状态">
          <div className="gh-drawer-card-head">
            <span className="gh-drawer-card-title">组织状态</span>
            <Badge variant="outline">{role ? ROLE_LABEL[role] : '…'}</Badge>
          </div>
          <div className="gh-drawer-stats">
            <div>
              <b>{reposQuery.isLoading ? '…' : repos.length}</b>
              <span>仓库</span>
            </div>
            <div>
              <b>{membersQuery.isLoading ? '…' : members.length}</b>
              <span>成员</span>
            </div>
            <div>
              <b>{pendingLoading ? '…' : pending.length}</b>
              <span>待审批</span>
            </div>
          </div>
          <div className="gh-drawer-quota">
            <span>单对象 {quotaText(orgInfo?.quotaObjectSize)}</span>
            <span>存储 {quotaText(orgInfo?.quotaStorage)}</span>
          </div>
        </section>
      ) : (
        <div className="gh-drawer-empty">还没有组织</div>
      )}

      {currentSlug && (
        <section className="gh-drawer-section" aria-label="待审批提交">
          <div className="gh-drawer-section-head">
            <span>待审批</span>
            <span className="gh-drawer-count">{pendingLoading ? '…' : pending.length}</span>
          </div>
          {pendingLoading ? (
            <div className="gh-drawer-empty">正在汇总待审批…</div>
          ) : pending.length === 0 ? (
            <div className="gh-drawer-empty">暂无待审批提交</div>
          ) : (
            <>
              {pending.slice(0, 4).map(({ submission, repoName, repoSlug }) => (
                <Link
                  key={submission.id}
                  to={`/${currentSlug}/${repoSlug}/assets?view=review&submission=${submission.id}`}
                  className="gh-drawer-pending"
                >
                  <span className="gh-drawer-pending-title">{submission.title}</span>
                  <span className="gh-drawer-pending-meta">
                    {repoName} · r{submission.baseRevision}
                  </span>
                </Link>
              ))}
              {pending.length > 4 && (
                <div className="gh-drawer-more">还有 {pending.length - 4} 项待审批</div>
              )}
            </>
          )}
        </section>
      )}

      <section className="gh-drawer-section" aria-label="快捷工具">
        <div className="gh-drawer-section-head">
          <span>快捷工具</span>
        </div>
        <div className="gh-drawer-nav">
          <button type="button" className="gh-drawer-item" onClick={onOpenSearch}>
            <Search size={15} />
            <span>Search Everywhere</span>
            <kbd className="gh-drawer-kbd">⌘K</kbd>
          </button>
          <button type="button" className="gh-drawer-item" onClick={onOpenTokens}>
            <KeyRound size={15} />
            <span>访问令牌</span>
          </button>
          <button
            type="button"
            className="gh-drawer-item"
            onClick={handleRefresh}
            disabled={refreshing || !currentSlug}
            title={currentSlug ? '刷新组织、仓库、成员与待审批数据' : undefined}
          >
            <RefreshCw size={15} className={cn(refreshing && 'gh-drawer-spin')} />
            <span>{refreshing ? '刷新中…' : '刷新组织数据'}</span>
          </button>
        </div>
      </section>

      {currentSlug && (
        <section className="gh-drawer-repos" aria-label="常用仓库">
          <div className="gh-drawer-repos-head">
            <span>常用仓库</span>
            <button
              type="button"
              className={cn('gh-drawer-repos-search', repoSearchOpen && 'active')}
              onClick={toggleRepoSearch}
              aria-label="筛选仓库"
              aria-expanded={repoSearchOpen}
              title="筛选仓库"
            >
              <Search size={14} />
            </button>
          </div>
          {repoSearchOpen && (
            <label className="gh-drawer-repo-filter">
              <Search size={13} />
              <input
                value={repoQuery}
                onChange={(event) => setRepoQuery(event.target.value)}
                placeholder="查找仓库…"
                aria-label="查找仓库"
                autoFocus
              />
            </label>
          )}
          <div className="gh-drawer-repo-list">
            {reposQuery.isLoading ? (
              <div className="gh-drawer-empty">正在加载仓库…</div>
            ) : visibleRepos.length === 0 ? (
              <div className="gh-drawer-empty">
                {repos.length === 0 ? '这个组织还没有仓库' : '没有匹配的仓库'}
              </div>
            ) : (
              visibleRepos.map((repo) => (
                <div className="gh-drawer-repo-row" key={repo.id}>
                  <Link
                    to={`/${currentSlug}/${repo.slug}`}
                    className="gh-drawer-repo-item"
                    title={`${orgInfo?.name ?? currentSlug}/${repo.name}`}
                  >
                    <span className="gh-drawer-repo-avatar" aria-hidden="true">
                      {letterOf(repo.name)}
                    </span>
                    <span className="gh-drawer-repo-path">
                      <b>{repo.name}</b>
                      <span className="gh-drawer-repo-org">
                        {orgInfo?.name ?? currentSlug}/{repo.slug}
                      </span>
                    </span>
                    <span className="gh-drawer-repo-rev">r{repo.latestRevision}</span>
                  </Link>
                  <Link
                    to={`/${currentSlug}/${repo.slug}/assets`}
                    className="gh-drawer-repo-quick"
                    aria-label={`进入 ${repo.name} 工作台`}
                    title="进入工作台"
                  >
                    <FolderKanban size={13} />
                  </Link>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  )
}
