import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/app-shell'
import { LoginPage } from '@/pages/login-page'
import { OrgPage } from '@/pages/org-page'
import { OrgsPage } from '@/pages/orgs-page'
import { RepoPage } from '@/pages/repo-page'

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AppShell />}>
        <Route index element={<OrgsPage />} />
        <Route path="/o/:org" element={<OrgPage />} />
        <Route path="/o/:org/r/:repo" element={<RepoPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
