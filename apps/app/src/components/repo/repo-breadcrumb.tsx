import { prefetchRepo, repoHref } from '@/lib/repo-navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Boxes, Check, ChevronDown, ChevronRight } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '@allin-assets/api-client'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@allin-assets/ui'

/** 仓库页面面包屑：组织 / 当前仓库（可下拉直接切换当前组织下的仓库；workspace 模式下切到目标仓库的资源管理器） */
export function RepoBreadcrumb({
  org,
  repo,
  repoName,
  destination = 'overview',
}: {
  org: string
  repo: string
  repoName?: string
  destination?: 'overview' | 'workspace' | 'staging'
}) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const orgQuery = useQuery({
    queryKey: ['org', org],
    queryFn: () => api.org(org),
    enabled: !!org,
  })
  const reposQuery = useQuery({
    queryKey: ['repos', org],
    queryFn: () => api.repos(org),
    enabled: !!org,
  })
  const repos = reposQuery.data?.items ?? []
  const orgName = orgQuery.data?.org.name ?? org
  const currentName = repoName ?? repos.find((item) => item.slug === repo)?.name ?? repo

  return (
    <nav className="repo-crumbs" aria-label="仓库面包屑">
      <Link to={`/${org}`} className="repo-crumb-org">
        <span>{orgName}</span>
      </Link>
      <ChevronRight className="repo-crumb-sep" size={14} aria-hidden="true" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="repo-crumb-switch"
            aria-label="切换仓库"
            title={currentName + ' · 切换仓库'}
          >
            <Boxes size={16} />
            <span>{currentName}</span>
            <ChevronDown size={13} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuLabel>切换仓库</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {repos.length === 0 ? (
            <DropdownMenuItem disabled>没有可切换的仓库</DropdownMenuItem>
          ) : (
            repos.map((item) => (
              <DropdownMenuItem
                key={item.id}
                className="repo-crumb-item"
                onFocus={() => prefetchRepo(client, org, item)}
                onPointerEnter={() => prefetchRepo(client, org, item)}
                onSelect={() => {
                  if (item.slug === repo) return
                  if (
                    document.querySelector('[data-unsaved=true]') &&
                    !confirm('切换仓库将放弃未保存的修改，确认继续？')
                  )
                    return
                  navigate(repoHref(client, org, item.slug, destination))
                }}
              >
                <Boxes size={13} />
                <span className="repo-crumb-item-name">{item.name}</span>
                <span className="repo-crumb-slug">/{item.slug}</span>
                <span className="repo-crumb-rev">
                  {item.latestRevision > 0 ? `r${item.latestRevision}` : '空仓库'}
                </span>
                {item.slug === repo && <Check size={13} />}
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  )
}
