import { useQuery } from '@tanstack/react-query'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import { api } from '@allin-assets/api-client'

/** /:org 不再展示独立组织页：直接进入该组织第一个仓库概览，没有仓库则回首页概览 */
export function OrgRedirect() {
  const { org = '' } = useParams()
  const reposQuery = useQuery({
    queryKey: ['repos', org],
    queryFn: () => api.repos(org),
    enabled: !!org,
  })

  if (reposQuery.isLoading) {
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <span className="ide-hint">正在进入组织…</span>
          </div>
        </div>
      </main>
    )
  }

  const first = reposQuery.data?.items[0]
  return <Navigate to={first ? `/${org}/${first.slug}` : '/'} replace />
}

/** 旧地址 /o/:org/r/:repo → /:org/:repo/assets（旧链接指向工作台），保留查询参数 */
export function LegacyRepoRedirect() {
  const { org = '', repo = '' } = useParams()
  const location = useLocation()
  return <Navigate to={`/${org}/${repo}/assets${location.search}`} replace />
}

/** 旧地址 /o/:org → /:org（再由 OrgRedirect 进入首个仓库概览） */
export function LegacyOrgRedirect() {
  const { org = '' } = useParams()
  return <Navigate to={`/${org}`} replace />
}
