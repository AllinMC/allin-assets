import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Boxes, FolderKanban, GitBranch, Inbox, Lock } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, ApiError, type TreeEntry } from '@allin-assets/api-client'
import {
  AnimatedGradientText,
  BlurFade,
  BorderBeam,
  Button,
  DotPattern,
  MagicCard,
  NumberTicker,
  ShimmerButton,
} from '@allin-assets/ui'
import { formatBytes, formatTime } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import { CATEGORY_KEYS, CATEGORY_META, categoryOf, type AssetCat } from '@/lib/repo-explorer'

const EMPTY_ENTRIES: TreeEntry[] = []
const WORKSPACE_QUERY_KEYS = ['view', 'dir', 'file', 'rev', 'commit', 'submission', 'cat']

/** 仓库概览：`/:org/:repo`。侧栏点击仓库先到这里，再由「进入仓库资源」跳到工作台 */
export function RepoOverviewPage() {
  const { org = '', repo = '' } = useParams()
  const location = useLocation()
  const search = new URLSearchParams(location.search)
  const looksLikeWorkspaceLink = WORKSPACE_QUERY_KEYS.some((key) => search.has(key))
  if (looksLikeWorkspaceLink) {
    return <Navigate to={`/${org}/${repo}/assets${location.search}`} replace />
  }
  return <RepoOverviewContent org={org} repo={repo} />
}

function RepoOverviewContent({ org, repo }: { org: string; repo: string }) {
  const location = useLocation()
  const navigate = useNavigate()
  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org, repo),
    enabled: !!org && !!repo,
  })
  const orgQuery = useQuery({
    queryKey: ['org', org],
    queryFn: () => api.org(org),
    enabled: !!org,
  })
  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const treeQuery = useQuery({
    queryKey: ['tree', org, repo, latest],
    queryFn: () => api.tree(org, repo, latest),
    enabled: !!org && !!repo && latest > 0,
  })
  const commitsQuery = useQuery({
    queryKey: ['commits', org, repo],
    queryFn: () => api.commits(org, repo, 100),
    enabled: !!org && !!repo,
  })
  const submissionsQuery = useQuery({
    queryKey: ['submissions', org, repo],
    queryFn: () => api.submissions(org, repo),
    enabled: !!org && !!repo,
  })
  const locksQuery = useQuery({
    queryKey: ['locks', org, repo],
    queryFn: () => api.locks(org, repo),
    enabled: !!org && !!repo,
  })
  const membersQuery = useQuery({
    queryKey: ['members', org],
    queryFn: () => api.members(org),
    enabled: !!org,
  })
  const entries = treeQuery.data?.entries ?? EMPTY_ENTRIES
  const revisions = commitsQuery.data?.items ?? []
  const submissions = submissionsQuery.data?.items ?? []
  const locks = locksQuery.data?.items ?? []
  const memberNames = useMemo(
    () =>
      new Map(
        (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
      ),
    [membersQuery.data],
  )
  const categoryCounts = useMemo(() => {
    const counts: Record<AssetCat, number> = {
      model: 0,
      image: 0,
      audio: 0,
      text: 0,
      other: 0,
    }
    for (const entry of entries) counts[categoryOf(entry.path)] += 1
    return counts
  }, [entries])

  // 仓库概览侧栏的 hash 导航（#composition / #revisions）
  useEffect(() => {
    const targetId = location.hash.slice(1)
    if (!targetId) return
    const target = document.getElementById(targetId)
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [location.hash, treeQuery.isSuccess, commitsQuery.isSuccess])

  if (repoQuery.isLoading || orgQuery.isLoading) {
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <span className="ide-hint">正在加载仓库概览…</span>
          </div>
        </div>
      </main>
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
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <p className="text-sm text-destructive">{message}</p>
            <p className="ide-hint" style={{ marginTop: 8 }}>
              <Link to="/" style={{ color: 'var(--ide-link)' }}>
                ← 返回概览
              </Link>
            </p>
          </div>
        </div>
      </main>
    )
  }

  const repoData = repoQuery.data.repo
  const orgData = orgQuery.data
  const pendingCount = submissions.filter((item) => item.status === 'in_review').length
  const totalBytes = entries.reduce((sum, entry) => sum + entry.size, 0)
  const pathPackages = new Set(
    entries.map((entry) => {
      const index = entry.path.lastIndexOf('/')
      return index < 0 ? '' : entry.path.slice(0, index)
    }),
  ).size
  const latestCommit = revisions.find((revision) => revision.number === latest) ?? revisions[0]
  const workspaceHref = `/${org}/${repo}/assets`

  return (
    <main className="ide-center">
      <div className="ide-editor">
        <div className="ide-page ov-page">
          <div className="ov-hero">
            <DotPattern
              className="ov-dots text-[var(--ide-muted)]"
              width={22}
              height={22}
              glow
              cr={1}
            />
            <BlurFade>
              <nav className="ov-crumbs" aria-label="面包屑">
                <Link to="/">概览</Link>
                <span className="csep">›</span>
                <span>{orgData.org.name}</span>
                <span className="csep">›</span>
                <b>{repoData.name}</b>
              </nav>
              <div className="ov-head">
                <div>
                  <div className="ov-eyebrow">
                    <FolderKanban size={13} /> 仓库概览
                  </div>
                  <h1 className="ov-title">
                    <AnimatedGradientText
                      className="ov-gradient-title"
                      colorFrom="#3871e1"
                      colorTo="#8b5cf6"
                      speed={0.7}
                    >
                      {repoData.name}
                    </AnimatedGradientText>
                  </h1>
                  <div className="ov-sub">
                    <span className="ov-mono">
                      /{org}/{repo}
                    </span>
                    <span>·</span>
                    <span>{ROLE_LABEL[orgData.role]}</span>
                    <span>·</span>
                    <span>{latest > 0 ? `main @ r${latest}` : '尚无修订'}</span>
                  </div>
                </div>
                <ShimmerButton
                  type="button"
                  className="ov-shimmer"
                  background="#3871e1"
                  shimmerColor="#ffffff"
                  shimmerSize="0.08em"
                  shimmerDuration="2.6s"
                  borderRadius="8px"
                  onClick={() => navigate(workspaceHref)}
                >
                  进入仓库资源 <ArrowRight size={14} />
                </ShimmerButton>
              </div>
            </BlurFade>
          </div>

          <BlurFade delay={0.04}>
            <div className="ov-stats">
              <MagicCard
                className="ov-stat ov-stat-magic"
                gradientSize={220}
                gradientColor="rgba(56, 113, 225, 0.10)"
                gradientFrom="#3871e1"
                gradientTo="#8b5cf6"
                gradientOpacity={0.85}
              >
                <span className="ov-stat-label">
                  <GitBranch size={12} /> 最新修订
                </span>
                <span className="ov-stat-value">
                  {latest > 0 ? (
                    <>
                      r<NumberTicker value={latest} className="ov-stat-tick" />
                    </>
                  ) : (
                    '—'
                  )}
                </span>
                <span className="ov-stat-hint">
                  {latestCommit ? latestCommit.message : '尚无提交'}
                </span>
              </MagicCard>
              <MagicCard
                className="ov-stat ov-stat-magic"
                gradientSize={220}
                gradientColor="rgba(56, 113, 225, 0.10)"
                gradientFrom="#3871e1"
                gradientTo="#8b5cf6"
                gradientOpacity={0.85}
              >
                <span className="ov-stat-label">
                  <Boxes size={12} /> 素材总数
                </span>
                <span className="ov-stat-value">
                  <NumberTicker value={entries.length} className="ov-stat-tick" />
                </span>
                <span className="ov-stat-hint">
                  {formatBytes(totalBytes)} · {pathPackages} 个路径包
                </span>
              </MagicCard>
              <MagicCard
                className="ov-stat ov-stat-magic"
                gradientSize={220}
                gradientColor="rgba(56, 113, 225, 0.10)"
                gradientFrom="#3871e1"
                gradientTo="#8b5cf6"
                gradientOpacity={0.85}
              >
                <span className="ov-stat-label">
                  <Inbox size={12} /> 待审批
                </span>
                <span className="ov-stat-value">
                  <NumberTicker value={pendingCount} className="ov-stat-tick" />
                </span>
                <span className="ov-stat-hint">共 {submissions.length} 个审批单</span>
              </MagicCard>
              <MagicCard
                className="ov-stat ov-stat-magic"
                gradientSize={220}
                gradientColor="rgba(56, 113, 225, 0.10)"
                gradientFrom="#3871e1"
                gradientTo="#8b5cf6"
                gradientOpacity={0.85}
              >
                <span className="ov-stat-label">
                  <Lock size={12} /> 文件锁
                </span>
                <span className="ov-stat-value">
                  <NumberTicker value={locks.length} className="ov-stat-tick" />
                </span>
                <span className="ov-stat-hint">当前有效锁</span>
              </MagicCard>
            </div>
          </BlurFade>

          <div className="ov-grid">
            <BlurFade delay={0.07}>
              <section className="ov-panel" id="composition">
                <div className="ov-panel-head">
                  <h2>素材组成</h2>
                  <span>{entries.length > 0 ? `${entries.length} 个素材` : '暂无素材'}</span>
                </div>
                {entries.length === 0 ? (
                  <div className="ov-empty">尚无素材。进入仓库资源后可上传文件创建首个提交。</div>
                ) : (
                  <>
                    <div className="ov-cat-list">
                      {CATEGORY_KEYS.filter((key) => categoryCounts[key] > 0).map((key) => {
                        const count = categoryCounts[key]
                        const percent = Math.round((count / entries.length) * 100)
                        return (
                          <div className="ov-cat-row" key={key}>
                            <span
                              className="ov-cat-dot"
                              style={{ background: CATEGORY_META[key].color }}
                              aria-hidden="true"
                            />
                            <span className="ov-cat-name">{CATEGORY_META[key].label}</span>
                            <span className="ov-cat-bar">
                              <span
                                className="ov-cat-fill"
                                style={{
                                  width: `${percent}%`,
                                  background: CATEGORY_META[key].color,
                                }}
                              />
                            </span>
                            <span className="ov-cat-count">{count}</span>
                          </div>
                        )
                      })}
                    </div>
                    <div className="ov-meta-line">
                      <span>目录 / 路径包</span>
                      <b>{pathPackages} 个</b>
                    </div>
                  </>
                )}
              </section>
            </BlurFade>

            <BlurFade delay={0.1}>
              <section className="ov-panel" id="revisions">
                <div className="ov-panel-head">
                  <h2>最近修订</h2>
                  <span>main 线性主线</span>
                </div>
                {revisions.length === 0 ? (
                  <div className="ov-empty">还没有修订记录。</div>
                ) : (
                  <ol className="ov-revs">
                    {revisions.slice(0, 4).map((revision) => (
                      <li key={revision.id}>
                        <span className="ov-rev-no">r{revision.number}</span>
                        <div>
                          <div className="ov-rev-msg">{revision.message}</div>
                          <div className="ov-rev-meta">
                            {memberNames.get(revision.authorId) ?? revision.authorId.slice(0, 8)} ·{' '}
                            {formatTime(revision.createdAt)}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </BlurFade>
          </div>

          <BlurFade delay={0.13}>
            <section className="ov-panel ov-panel-work">
              <BorderBeam size={120} duration={12} colorFrom="#3871e1" colorTo="#8b5cf6" />
              <div>
                <h2>仓库资源</h2>
                <p>浏览目录与分类素材、查看版本历史与审批队列，并上传新资源。</p>
              </div>
              <Button asChild size="sm">
                <Link to={workspaceHref}>
                  进入仓库资源 <ArrowRight size={14} />
                </Link>
              </Button>
            </section>
          </BlurFade>
        </div>
      </div>
    </main>
  )
}
