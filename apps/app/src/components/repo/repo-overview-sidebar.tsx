import { Boxes, GitBranch, LayoutGrid } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { cn } from '@allin-assets/ui'

/** 仓库概览侧栏：独立的仓库导航路由（仓库概览 / 素材组成 / 最近修订） */
export function RepoOverviewSidebar({
  org,
  repo,
  repoName,
}: {
  org: string
  repo: string
  repoName: string
}) {
  const location = useLocation()
  const base = `/${org}/${repo}`
  const hash = location.hash
  const overviewActive = hash === '' || hash === '#overview'

  return (
    <nav className="ds-side-scroll" aria-label="仓库概览导航">
      <div className="ds-side-section">导航</div>
      <Link to={base} className={cn('ds-side-link', overviewActive && 'active')}>
        <LayoutGrid size={14} />
        <span>仓库概览</span>
      </Link>
      <Link
        to={`${base}#composition`}
        className={cn('ds-side-link', hash === '#composition' && 'active')}
      >
        <Boxes size={14} />
        <span>素材组成</span>
      </Link>
      <Link
        to={`${base}#revisions`}
        className={cn('ds-side-link', hash === '#revisions' && 'active')}
      >
        <GitBranch size={14} />
        <span>最近修订</span>
      </Link>

      <div className="ds-side-section">当前仓库</div>
      <div className="ds-side-context">
        <span className="ds-side-context-icon">
          <Boxes size={14} />
        </span>
        <span className="ds-side-context-text">
          <b>{repoName || repo}</b>
          <span>
            /{org}/{repo}
          </span>
        </span>
      </div>
    </nav>
  )
}
