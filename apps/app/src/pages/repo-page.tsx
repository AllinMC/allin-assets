import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, FileText, GitCompare, GitPullRequest, History } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ApiError } from '@/lib/api'
import { can } from '@/lib/permissions'
import { RoleBadge } from '@/components/app-shell'
import { RepoCommitsTab } from '@/components/repo-commits-tab'
import { RepoDiffTab } from '@/components/repo-diff-tab'
import { RepoFilesTab } from '@/components/repo-files-tab'
import { RepoSubmissionsTab } from '@/components/repo-submissions-tab'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

type TabKey = 'files' | 'submissions' | 'commits' | 'diff'

export function RepoPage() {
  const { org: orgSlug = '', repo: repoSlug = '' } = useParams()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<TabKey>('files')
  const [filesRev, setFilesRev] = useState<number | undefined>(undefined)
  const [filesKey, setFilesKey] = useState(0)

  const orgQuery = useQuery({
    queryKey: ['org', orgSlug],
    queryFn: () => api.org(orgSlug),
    enabled: !!orgSlug,
  })
  const repoQuery = useQuery({
    queryKey: ['repo', orgSlug, repoSlug],
    queryFn: () => api.repo(orgSlug, repoSlug),
    enabled: !!orgSlug && !!repoSlug,
  })
  const commitsQuery = useQuery({
    queryKey: ['commits', orgSlug, repoSlug],
    queryFn: () => api.commits(orgSlug, repoSlug, 100),
    enabled: !!orgSlug && !!repoSlug,
  })
  const membersQuery = useQuery({
    queryKey: ['members', orgSlug],
    queryFn: () => api.members(orgSlug),
    enabled: !!orgSlug,
  })

  function goFiles(rev?: number) {
    setFilesRev(rev)
    setFilesKey((key) => key + 1)
    setTab('files')
  }

  if (repoQuery.isLoading || orgQuery.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-4 w-52" />
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-9 w-80" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    )
  }

  if (repoQuery.isError || orgQuery.isError || !repoQuery.data || !orgQuery.data) {
    const notFound =
      (repoQuery.error instanceof ApiError && repoQuery.error.status === 404) ||
      (orgQuery.error instanceof ApiError && orgQuery.error.status === 404)
    const message = notFound
      ? '仓库不存在，或你没有访问权限'
      : ((repoQuery.error as Error | null)?.message ??
        (orgQuery.error as Error | null)?.message ??
        '加载失败')
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-destructive">{message}</p>
        <Button asChild variant="outline" size="sm">
          <Link to={`/o/${orgSlug}`}>
            <ArrowLeft />
            返回仓库列表
          </Link>
        </Button>
      </div>
    )
  }

  const repo = repoQuery.data.repo
  const role = orgQuery.data.role
  const orgName = orgQuery.data.org.name
  const latestRevision = repo.latestRevision
  const revisions = commitsQuery.data?.items ?? []
  const members = membersQuery.data?.items ?? []
  const authorNames = new Map(members.map((member) => [member.userId, member.displayName]))

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4">
        <nav className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link to="/" className="hover:text-foreground">
            组织总览
          </Link>
          <span>/</span>
          <Link to={`/o/${orgSlug}`} className="hover:text-foreground">
            {orgName}
          </Link>
          <span>/</span>
          <span className="text-foreground">{repo.name}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{repo.name}</h1>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="font-mono">/{repo.slug}</span>
              <Badge
                variant="outline"
                className="border-violet-500/30 bg-violet-500/10 font-mono text-violet-300"
              >
                r{latestRevision}
              </Badge>
              <RoleBadge role={role} />
            </div>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to={`/o/${orgSlug}`}>
              <ArrowLeft />
              返回仓库列表
            </Link>
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)}>
        <TabsList className="flex w-full flex-wrap sm:w-fit">
          <TabsTrigger value="files">
            <FileText />
            文件浏览
          </TabsTrigger>
          <TabsTrigger value="submissions">
            <GitPullRequest />
            提交与审批
          </TabsTrigger>
          <TabsTrigger value="commits">
            <History />
            修订历史
          </TabsTrigger>
          <TabsTrigger value="diff">
            <GitCompare />
            差异
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === 'files' && (
        <RepoFilesTab
          key={filesKey}
          initialRev={filesRev}
          org={orgSlug}
          repo={repoSlug}
          latestRevision={latestRevision}
          revisions={revisions}
          canWrite={can(role, 'repo.write')}
          onSubmitted={() => {
            void queryClient.invalidateQueries({ queryKey: ['submissions', orgSlug, repoSlug] })
            setTab('submissions')
          }}
        />
      )}

      {tab === 'submissions' && (
        <RepoSubmissionsTab
          org={orgSlug}
          repo={repoSlug}
          role={role}
          members={members}
          onGoFiles={() => setTab('files')}
        />
      )}

      {tab === 'commits' && (
        <RepoCommitsTab
          revisions={revisions}
          authorNames={authorNames}
          onViewRevision={(rev) => goFiles(rev)}
        />
      )}

      {tab === 'diff' && (
        <RepoDiffTab org={orgSlug} repo={repoSlug} latestRevision={latestRevision} />
      )}
    </div>
  )
}
