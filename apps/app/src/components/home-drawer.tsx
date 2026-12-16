import { useQueries } from '@tanstack/react-query'
import {
  Boxes,
  FolderKanban,
  GitBranch,
  GitPullRequest,
  Home,
  KeyRound,
  Search,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, type Membership } from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'

function letterOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?'
}

/** 首页 / 组织首页抽屉：全局导航 + 探索快捷项 + 可搜索的常用仓库 */
export function HomeDrawer({
  memberships,
  orgSlug,
  activeOrgSlug,
  onOpenSearch,
  onOpenTokens,
}: {
  memberships: Membership[]
  orgSlug: string | undefined
  activeOrgSlug: string
  onOpenSearch: () => void
  onOpenTokens: () => void
}) {
  const location = useLocation()
  const [repoSearchOpen, setRepoSearchOpen] = useState(false)
  const [repoQuery, setRepoQuery] = useState('')

  const repoQueries = useQueries({
    queries: memberships.map((membership) => ({
      queryKey: ['repos', membership.slug],
      queryFn: () => api.repos(membership.slug),
      enabled: !!membership.slug,
    })),
  })

  const currentOrg =
    memberships.find((item) => item.slug === orgSlug) ??
    memberships.find((item) => item.slug === activeOrgSlug) ??
    null
  const currentSlug = currentOrg?.slug ?? null
  const entries = memberships.flatMap((membership, index) =>
    (repoQueries[index]?.data?.items ?? []).map((repo) => ({
      orgSlug: membership.slug,
      orgName: membership.name,
      repo,
    })),
  )
  const reposLoading = memberships.length > 0 && repoQueries.some((query) => query.isLoading)
  const normalized = repoQuery.trim().toLowerCase()
  const filteredEntries = normalized
    ? entries.filter((entry) =>
        `${entry.orgName}/${entry.repo.name} ${entry.orgSlug}/${entry.repo.slug}`
          .toLowerCase()
          .includes(normalized),
      )
    : entries
  const visibleRepos = filteredEntries.slice(0, 5)
  const firstRepo = entries.find((entry) => entry.orgSlug === currentSlug) ?? entries[0] ?? null
  const homeHref = currentSlug ? `/${currentSlug}` : '/'
  const repositoriesHref = currentSlug ? `/${currentSlug}?tab=repositories` : null
  const workspaceHref = firstRepo ? `/${firstRepo.orgSlug}/${firstRepo.repo.slug}/assets` : null
  const reviewHref = workspaceHref ? `${workspaceHref}?view=review` : null
  const gitHref = workspaceHref ? `${workspaceHref}?view=git` : null
  const homeActive = location.pathname === '/' || !!orgSlug

  const toggleRepoSearch = () => {
    const next = !repoSearchOpen
    setRepoSearchOpen(next)
    if (!next) setRepoQuery('')
  }

  return (
    <div className="ds-side-scroll gh-drawer">
      <nav className="gh-drawer-nav" aria-label="全局导航">
        <Link
          to={homeHref}
          className={cn('gh-drawer-item', homeActive && 'active')}
          aria-current={homeActive ? 'page' : undefined}
        >
          <Home size={15} />
          <span>首页</span>
        </Link>
        {repositoriesHref && (
          <Link to={repositoriesHref} className="gh-drawer-item">
            <Boxes size={15} />
            <span>全部仓库</span>
          </Link>
        )}
        {reviewHref && (
          <Link to={reviewHref} className="gh-drawer-item">
            <GitPullRequest size={15} />
            <span>提交与审批</span>
          </Link>
        )}
        {gitHref && (
          <Link to={gitHref} className="gh-drawer-item">
            <GitBranch size={15} />
            <span>版本控制</span>
          </Link>
        )}
      </nav>

      <div className="gh-drawer-divider" />

      <div className="gh-drawer-nav">
        <button type="button" className="gh-drawer-item" onClick={onOpenSearch}>
          <Search size={15} />
          <span>搜索</span>
          <kbd className="gh-drawer-kbd">⌘K</kbd>
        </button>
        <button type="button" className="gh-drawer-item" onClick={onOpenTokens}>
          <KeyRound size={15} />
          <span>访问令牌</span>
        </button>
        {workspaceHref && (
          <Link to={workspaceHref} className="gh-drawer-item">
            <FolderKanban size={15} />
            <span>进入工作台</span>
          </Link>
        )}
      </div>

      {memberships.length > 0 && (
        <>
          <div className="gh-drawer-divider" />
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
              {reposLoading ? (
                <div className="gh-drawer-empty">正在加载仓库…</div>
              ) : visibleRepos.length === 0 ? (
                <div className="gh-drawer-empty">
                  {entries.length === 0 ? '还没有仓库' : '没有匹配的仓库'}
                </div>
              ) : (
                visibleRepos.map((entry) => (
                  <Link
                    key={`${entry.orgSlug}/${entry.repo.slug}`}
                    to={`/${entry.orgSlug}/${entry.repo.slug}`}
                    className="gh-drawer-repo-item"
                    title={`${entry.orgName}/${entry.repo.name}`}
                  >
                    <span className="gh-drawer-repo-avatar" aria-hidden="true">
                      {letterOf(entry.repo.name)}
                    </span>
                    <span className="gh-drawer-repo-path">
                      <span className="gh-drawer-repo-org">{entry.orgName}/</span>
                      <b>{entry.repo.name}</b>
                    </span>
                  </Link>
                ))
              )}
            </div>
            {repositoriesHref && (
              <Link to={repositoriesHref} className="gh-drawer-showmore">
                查看全部仓库
              </Link>
            )}
          </section>
        </>
      )}
    </div>
  )
}
