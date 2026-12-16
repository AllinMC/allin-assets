import { Navigate, useLocation, useParams } from 'react-router-dom'

/** 旧地址 /o/:org/r/:repo → /:org/:repo/assets（旧链接指向工作台），保留查询参数 */
export function LegacyRepoRedirect() {
  const { org = '', repo = '' } = useParams()
  const location = useLocation()
  return <Navigate to={`/${org}/${repo}/assets${location.search}`} replace />
}

/** 旧地址 /o/:org → /:org（组织首页） */
export function LegacyOrgRedirect() {
  const { org = '' } = useParams()
  return <Navigate to={`/${org}`} replace />
}
