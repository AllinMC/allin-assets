import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/app-shell'
import { LoginPage } from '@/pages/login-page'
import { OrgsPage } from '@/pages/orgs-page'
import { RepoPage } from '@/pages/repo-page'
import { LegacyOrgRedirect, LegacyRepoRedirect, OrgRedirect } from '@/pages/route-redirects'

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AppShell />}>
        <Route index element={<OrgsPage />} />
        <Route path="/:org/:repo" element={<RepoPage />} />
        <Route path="/:org" element={<OrgRedirect />} />
        <Route path="/o/:org/r/:repo" element={<LegacyRepoRedirect />} />
        <Route path="/o/:org" element={<LegacyOrgRedirect />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
