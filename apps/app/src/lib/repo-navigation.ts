import { api, type Repo } from '@allin-assets/api-client'
import type { QueryClient } from '@tanstack/react-query'

export type Destination = 'overview' | 'workspace' | 'staging'
function route(org: string, repo: string, destination: Destination) {
  return (
    '/' +
    org +
    '/' +
    repo +
    (destination === 'overview' ? '' : destination === 'workspace' ? '/assets' : '/staging')
  )
}
// 只记录浏览位置。弹窗、审批操作和自动打开文件的指令不能重复执行。
export function rememberVisit(
  client: QueryClient,
  org: string,
  repo: string,
  destination: Destination,
  search: string,
) {
  const params = new URLSearchParams(search)
  const keep =
    destination === 'overview'
      ? ['tab', 'layout']
      : destination === 'workspace'
        ? ['dir', 'file', 'cat', 'view', 'rev', 'commit', 'submission']
        : ['dir']
  const query = new URLSearchParams()
  for (const name of keep) {
    const value = params.get(name)
    if (value) query.set(name, value)
  }
  client.setQueryData(['visit', org, repo, destination], query.size ? '?' + query.toString() : '')
  client.setQueryData(['recent-repo', org], repo)
}
export function repoHref(client: QueryClient, org: string, repo: string, destination: Destination) {
  return (
    route(org, repo, destination) +
    (client.getQueryData<string>(['visit', org, repo, destination]) ?? '')
  )
}
export function prefetchRepo(client: QueryClient, org: string, repo: Repo) {
  if (!repo.latestRevision) return
  const slug = repo.slug
  void client.prefetchQuery({ queryKey: ['repo', org, slug], queryFn: () => api.repo(org, slug) })
  void client.prefetchQuery({
    queryKey: ['tree', org, slug, repo.latestRevision],
    queryFn: () => api.tree(org, slug, repo.latestRevision),
  })
}
