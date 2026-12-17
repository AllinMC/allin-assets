import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/app-shell'
import { HomePage } from '@/pages/home-page'
import { LoginPage } from '@/pages/login-page'
import { OrgHomePage } from '@/pages/org-home-page'
import { RepoOverviewPage } from '@/pages/repo-overview-page'
import { RepoPage } from '@/pages/repo-page'
import { StagingPage } from '@/pages/staging-page'
import { SettingsPage } from '@/pages/settings-page'
import { LegacyOrgRedirect, LegacyRepoRedirect } from '@/pages/route-redirects'

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/:section" element={<SettingsPage />} />
        <Route path="/:org" element={<OrgHomePage />} />
        <Route path="/:org/:repo" element={<RepoOverviewPage />} />
        <Route path="/:org/:repo/assets" element={<RepoPage />} />
        <Route path="/:org/:repo/staging" element={<StagingPage />} />
        <Route path="/o/:org/r/:repo" element={<LegacyRepoRedirect />} />
        <Route path="/o/:org" element={<LegacyOrgRedirect />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
