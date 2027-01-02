import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { LegacyOrgRedirect, LegacyRepoRedirect } from '@/pages/route-redirects'

const AppShell = lazy(() => import('@/components/app-shell').then((m) => ({ default: m.AppShell })))
const HomePage = lazy(() => import('@/pages/home-page').then((m) => ({ default: m.HomePage })))
const LoginPage = lazy(() => import('@/pages/login-page').then((m) => ({ default: m.LoginPage })))
const OrgHomePage = lazy(() =>
  import('@/pages/org-home-page').then((m) => ({ default: m.OrgHomePage })),
)
const RepoOverviewPage = lazy(() =>
  import('@/pages/repo-overview-page').then((m) => ({ default: m.RepoOverviewPage })),
)
const RepoPage = lazy(() => import('@/pages/repo-page').then((m) => ({ default: m.RepoPage })))
const StagingPage = lazy(() =>
  import('@/pages/staging-page').then((m) => ({ default: m.StagingPage })),
)
const SettingsPage = lazy(() =>
  import('@/pages/settings-page').then((m) => ({ default: m.SettingsPage })),
)

export function App() {
  return (
    <Suspense
      fallback={
        <div className="grid h-full place-items-center text-sm text-muted-foreground" role="status">
          正在加载工作台…
        </div>
      }
    >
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
    </Suspense>
  )
}
