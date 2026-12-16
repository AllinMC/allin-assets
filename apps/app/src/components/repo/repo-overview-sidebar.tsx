import { Boxes, GitBranch, LayoutGrid } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { cn } from '@allin-assets/ui'

type RepoTab = 'assets' | 'overview' | 'revisions'

/** 仓库页面侧栏：素材库 / 概览 / 修订记录同级导航（不跳转到其它页面） */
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
  const search = new URLSearchParams(location.search)
  const rawTab = search.get('tab')
  const tab: RepoTab = rawTab === 'overview' || rawTab === 'revisions' ? rawTab : 'assets'
  const base = `/${org}/${repo}`

  const hrefFor = (next: RepoTab) => {
    const params = new URLSearchParams(search)
    if (next === 'assets') params.delete('tab')
    else params.set('tab', next)
    const query = params.toString()
    return `${base}${query ? `?${query}` : ''}`
  }

  return (
    <nav className="ds-side-scroll" aria-label="仓库页面导航">
      <Link to={hrefFor('assets')} className={cn('ds-side-link', tab === 'assets' && 'active')}>
        <LayoutGrid size={14} />
        <span>素材库</span>
      </Link>
      <Link to={hrefFor('overview')} className={cn('ds-side-link', tab === 'overview' && 'active')}>
        <Boxes size={14} />
        <span>概览</span>
      </Link>
      <Link
        to={hrefFor('revisions')}
        className={cn('ds-side-link', tab === 'revisions' && 'active')}
      >
        <GitBranch size={14} />
        <span>修订记录</span>
      </Link>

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
