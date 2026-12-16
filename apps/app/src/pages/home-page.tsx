import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Boxes, FolderKanban, GitCommitHorizontal, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { api } from '@allin-assets/api-client'
import { formatBytes, formatTime } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import {
  AnimatedGradientText,
  Badge,
  BlurFade,
  BorderBeam,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DotPattern,
  Input,
  Label,
  MagicCard,
  NumberTicker,
  ShimmerButton,
} from '@allin-assets/ui'

const orgSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,31}$/, '小写字母 / 数字 / 连字符，2~32 位'),
  name: z.string().min(1, '请输入组织名称').max(128, '最多 128 个字符'),
})
type OrgValues = z.infer<typeof orgSchema>
type HomeView = 'overview' | 'repos' | 'data'

const HOME_TABS: { id: HomeView; label: string; to: string }[] = [
  { id: 'overview', label: '概览', to: '/' },
  { id: 'repos', label: '仓库', to: '/?view=repos' },
  { id: 'data', label: '数据', to: '/?view=data' },
]

function viewOf(raw: string | null): HomeView {
  return raw === 'repos' || raw === 'data' ? raw : 'overview'
}

function quotaText(value: number | null | undefined): string {
  if (value === undefined) return '—'
  if (value === null) return '不限'
  return formatBytes(value)
}

/** 首页概览 home：概览 / 仓库 / 数据三个同级视图，仓库信息直接在首页内容区展示 */
export function HomePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const view = viewOf(searchParams.get('view'))
  const orgsQuery = useQuery({ queryKey: ['orgs'], queryFn: api.orgs })
  const orgs = orgsQuery.data?.items ?? []
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me })
  const currentSlug = meQuery.data?.orgs[0]?.slug ?? null
  const currentOrg = orgs.find((org) => org.slug === currentSlug) ?? null
  const reposQuery = useQuery({
    queryKey: ['repos', currentSlug],
    queryFn: () => api.repos(currentSlug ?? ''),
    enabled: !!currentSlug,
  })
  const repos = reposQuery.data?.items ?? []
  const totalRevisions = repos.reduce((sum, item) => sum + item.latestRevision, 0)
  const maxRepoRevision = repos.reduce((max, item) => Math.max(max, item.latestRevision), 0) || 1
  const membersQuery = useQuery({
    queryKey: ['members', currentSlug],
    queryFn: () => api.members(currentSlug ?? ''),
    enabled: !!currentSlug,
  })
  const recentKey = repos.map((repo) => `${repo.slug}@${repo.latestRevision}`).join(',')
  const recentQuery = useQuery({
    queryKey: ['home-recent', currentSlug, recentKey],
    queryFn: async () => {
      const org = currentSlug ?? ''
      const batches = await Promise.all(
        repos.slice(0, 6).map(async (repo) => {
          const data = await api.commits(org, repo.slug, 4)
          return data.items.map((revision) => ({
            ...revision,
            repoName: repo.name,
            repoSlug: repo.slug,
          }))
        }),
      )
      return batches
        .flat()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 6)
    },
    enabled: !!currentSlug && repos.length > 0,
  })
  const [open, setOpen] = useState(false)
  const memberNames = new Map(
    (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
  )

  const form = useForm<OrgValues>({
    resolver: zodResolver(orgSchema),
    defaultValues: { slug: '', name: '' },
  })

  const createOrg = useMutation({
    mutationFn: (values: OrgValues) => api.createOrg(values),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      await queryClient.invalidateQueries({ queryKey: ['orgs'] })
      toast.success(`已创建组织 ${data.org.name}`)
      setOpen(false)
      form.reset()
      navigate(`/${data.org.slug}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const statsGrid = (
    <div className="ov-stats">
      <MagicCard
        className="ov-stat ov-stat-magic"
        gradientSize={220}
        gradientColor="rgba(56, 113, 225, 0.10)"
        gradientFrom="#3871e1"
        gradientTo="#8b5cf6"
        gradientOpacity={0.85}
      >
        <span className="ov-stat-label">我的组织</span>
        <span className="ov-stat-value">
          <NumberTicker value={orgs.length} className="ov-stat-tick" />
        </span>
        <span className="ov-stat-hint">已加入的组织数量</span>
      </MagicCard>
      <MagicCard
        className="ov-stat ov-stat-magic"
        gradientSize={220}
        gradientColor="rgba(56, 113, 225, 0.10)"
        gradientFrom="#3871e1"
        gradientTo="#8b5cf6"
        gradientOpacity={0.85}
      >
        <span className="ov-stat-label">当前组织仓库</span>
        <span className="ov-stat-value">
          <NumberTicker value={repos.length} className="ov-stat-tick" />
        </span>
        <span className="ov-stat-hint">{currentOrg?.name ?? '—'}</span>
      </MagicCard>
      <MagicCard
        className="ov-stat ov-stat-magic"
        gradientSize={220}
        gradientColor="rgba(56, 113, 225, 0.10)"
        gradientFrom="#3871e1"
        gradientTo="#8b5cf6"
        gradientOpacity={0.85}
      >
        <span className="ov-stat-label">累计修订</span>
        <span className="ov-stat-value">
          <NumberTicker value={totalRevisions} className="ov-stat-tick" />
        </span>
        <span className="ov-stat-hint">当前组织仓库合计</span>
      </MagicCard>
      <MagicCard
        className="ov-stat ov-stat-magic"
        gradientSize={220}
        gradientColor="rgba(56, 113, 225, 0.10)"
        gradientFrom="#3871e1"
        gradientTo="#8b5cf6"
        gradientOpacity={0.85}
      >
        <span className="ov-stat-label">当前组织</span>
        <span className="ov-stat-value ov-stat-text">{currentOrg?.name ?? '—'}</span>
        <span className="ov-stat-hint">
          {currentOrg
            ? `/${currentOrg.slug} · ${ROLE_LABEL[currentOrg.role]}`
            : '在底部组织菜单切换'}
        </span>
      </MagicCard>
    </div>
  )

  const orgsSection = (
    <section className="ov-section">
      <div className="ov-section-head">
        <h2>我的组织</h2>
        <span className="ov-section-sub">选择组织查看其仓库概览</span>
      </div>
      <div className="ide-list">
        {orgs.map((org) => (
          <Link key={org.slug} to={`/${org.slug}`} className="ide-list-row">
            <FolderKanban size={14} className="ide-muted" />
            <div>
              <div className="ide-list-title">{org.name}</div>
              <div className="ide-list-sub">/{org.slug}</div>
            </div>
            <div className="ide-list-meta">
              单对象 {org.quotaObjectSize === null ? '不限' : formatBytes(org.quotaObjectSize)}
              <br />
              容量 {org.quotaStorage === null ? '不限' : formatBytes(org.quotaStorage)}
            </div>
            <Badge variant="outline" className="ide-rev-chip">
              {ROLE_LABEL[org.role]}
            </Badge>
            <ArrowRight size={13} className="ide-muted" />
          </Link>
        ))}
      </div>
    </section>
  )

  const recentSection = (
    <section className="ov-section">
      <div className="ov-section-head">
        <h2>最近修订</h2>
        <span className="ov-section-sub">当前组织各仓库最新提交</span>
      </div>
      {recentQuery.isLoading ? (
        <div className="ov-empty">正在加载最近修订…</div>
      ) : recentQuery.data && recentQuery.data.length > 0 ? (
        <div className="ide-list">
          {recentQuery.data.map((revision) => (
            <Link
              key={`${revision.repoSlug}-${revision.id}`}
              to={`/${currentOrg?.slug ?? ''}/${revision.repoSlug}?tab=revisions`}
              className="ide-list-row ov-activity-row"
            >
              <GitCommitHorizontal size={14} className="ide-muted" />
              <div>
                <div className="ide-list-title">{revision.message}</div>
                <div className="ide-list-sub">
                  {revision.repoName} · r{revision.number} ·{' '}
                  {memberNames.get(revision.authorId) ?? revision.authorId.slice(0, 8)}
                </div>
              </div>
              <div className="ide-list-meta">{formatTime(revision.createdAt)}</div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="ov-empty">当前组织仓库还没有修订记录</div>
      )}
    </section>
  )

  const repoCards = reposQuery.isLoading ? (
    <div className="ov-empty">正在加载仓库…</div>
  ) : repos.length === 0 ? (
    <div className="ov-empty">当前组织还没有仓库</div>
  ) : (
    <div className="ov-repo-grid">
      {repos.map((repo, index) => (
        <Link key={repo.id} to={`/${currentOrg?.slug ?? ''}/${repo.slug}`} className="ov-repo-card">
          {index === 0 && (
            <BorderBeam size={70} duration={11} colorFrom="#3871e1" colorTo="#8b5cf6" />
          )}
          <div className="ov-repo-card-top">
            <span className="ov-repo-ic">
              <Boxes size={14} />
            </span>
            <Badge variant="outline" className="ide-rev-chip">
              r{repo.latestRevision}
            </Badge>
          </div>
          <div className="ov-repo-name">{repo.name}</div>
          <div className="ov-repo-slug">
            /{currentOrg?.slug}/{repo.slug}
          </div>
          <div className="ov-repo-foot">
            <span>查看仓库</span>
            <ArrowRight size={13} />
          </div>
        </Link>
      ))}
    </div>
  )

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
              <div className="ide-page-head ov-head">
                <div>
                  <h1 className="ide-page-title">
                    <AnimatedGradientText
                      className="ov-gradient-title"
                      colorFrom="#3871e1"
                      colorTo="#8b5cf6"
                      speed={0.7}
                    >
                      概览
                    </AnimatedGradientText>
                  </h1>
                  <p className="ide-page-sub">
                    查看组织、仓库、修订与数据；在侧栏切换概览 / 仓库 / 数据视图。
                  </p>
                </div>
                <ShimmerButton
                  type="button"
                  className="ov-shimmer"
                  background="#3871e1"
                  shimmerColor="#ffffff"
                  shimmerSize="0.08em"
                  shimmerDuration="2.6s"
                  borderRadius="8px"
                  onClick={() => setOpen(true)}
                >
                  <Plus size={14} /> 创建组织
                </ShimmerButton>
              </div>
            </BlurFade>
          </div>

          <nav className="home-tabs" aria-label="首页视图" role="tablist">
            {HOME_TABS.map((tab) => (
              <Link
                key={tab.id}
                to={tab.to}
                role="tab"
                aria-selected={view === tab.id}
                className={`home-tab${view === tab.id ? ' on' : ''}`}
              >
                {tab.label}
              </Link>
            ))}
          </nav>

          {orgsQuery.isLoading ? (
            <div className="ov-empty">正在加载概览…</div>
          ) : orgs.length === 0 ? (
            <BlurFade delay={0.05}>
              <div className="ide-empty">
                <FolderKanban size={22} />
                <div>还没有组织</div>
                <div style={{ maxWidth: 380 }}>
                  创建第一个组织开始使用；创建者自动成为该组织的所有者，可以邀请成员并创建资产仓库。
                </div>
                <Button onClick={() => setOpen(true)}>
                  <Plus size={12} /> 创建组织
                </Button>
              </div>
            </BlurFade>
          ) : view === 'overview' ? (
            <div className="home-view" key="overview">
              <BlurFade delay={0.04}>{statsGrid}</BlurFade>
              <div className="ov-grid">
                <BlurFade delay={0.07}>{orgsSection}</BlurFade>
                <BlurFade delay={0.1}>{recentSection}</BlurFade>
              </div>
              <BlurFade delay={0.13}>
                <section className="ov-section">
                  <div className="ov-section-head">
                    <h2>当前组织仓库</h2>
                    <span className="ov-section-sub">
                      {currentOrg ? `${currentOrg.name} · 点击仓库查看仓库内容` : '等待组织信息'}
                    </span>
                  </div>
                  {repoCards}
                </section>
              </BlurFade>
            </div>
          ) : view === 'repos' ? (
            <div className="home-view" key="repos">
              <BlurFade delay={0.04}>
                <section className="ov-section">
                  <div className="ov-section-head">
                    <h2>仓库</h2>
                    <span className="ov-section-sub">
                      {currentOrg ? `${currentOrg.name} · ${repos.length} 个仓库` : '当前组织'}
                    </span>
                  </div>
                  {repoCards}
                </section>
              </BlurFade>
            </div>
          ) : (
            <div className="home-view" key="data">
              <BlurFade delay={0.04}>{statsGrid}</BlurFade>
              <div className="ov-grid">
                <BlurFade delay={0.07}>
                  <section className="ov-panel">
                    <div className="ov-panel-head">
                      <h2>数据摘要</h2>
                      <span>{currentOrg?.name ?? '当前组织'}</span>
                    </div>
                    <div className="ov-data-kv">
                      <div>
                        <span>我的角色</span>
                        <b>{currentOrg ? ROLE_LABEL[currentOrg.role] : '—'}</b>
                      </div>
                      <div>
                        <span>单对象上限</span>
                        <b>{quotaText(currentOrg?.quotaObjectSize)}</b>
                      </div>
                      <div>
                        <span>存储容量上限</span>
                        <b>{quotaText(currentOrg?.quotaStorage)}</b>
                      </div>
                      <div>
                        <span>已加入组织</span>
                        <b>{orgs.length} 个</b>
                      </div>
                      <div>
                        <span>当前组织仓库</span>
                        <b>{repos.length} 个</b>
                      </div>
                      <div>
                        <span>累计修订</span>
                        <b>{totalRevisions}</b>
                      </div>
                    </div>
                  </section>
                </BlurFade>
                <BlurFade delay={0.1}>
                  <section className="ov-panel">
                    <div className="ov-panel-head">
                      <h2>仓库修订分布</h2>
                      <span>{repos.length} 个仓库</span>
                    </div>
                    {reposQuery.isLoading ? (
                      <div className="ov-empty">正在加载仓库…</div>
                    ) : repos.length === 0 ? (
                      <div className="ov-empty">当前组织还没有仓库</div>
                    ) : (
                      <div className="ov-data-bars">
                        {repos.map((repo) => (
                          <div className="ov-data-row" key={repo.id}>
                            <Link
                              to={`/${currentOrg?.slug ?? ''}/${repo.slug}?tab=revisions`}
                              className="ov-data-name"
                            >
                              {repo.name}
                            </Link>
                            <span className="ov-data-bar">
                              <span
                                style={{
                                  width: `${Math.max(
                                    4,
                                    Math.round((repo.latestRevision / maxRepoRevision) * 100),
                                  )}%`,
                                }}
                              />
                            </span>
                            <b>r{repo.latestRevision}</b>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </BlurFade>
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>创建组织</DialogTitle>
            <DialogDescription>
              组织是租户边界：组织下有多个仓库，成员以角色共享组织级权限。
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={form.handleSubmit((values) => createOrg.mutate(values))}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="org-name">组织名称</Label>
              <Input id="org-name" placeholder="例如：AllinMC 美术组" {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="org-slug">Slug</Label>
              <Input
                id="org-slug"
                placeholder="allinmc"
                className="font-mono"
                {...form.register('slug')}
              />
              {form.formState.errors.slug && (
                <p className="text-xs text-destructive">{form.formState.errors.slug.message}</p>
              )}
            </div>
            <DialogFooter>
              <Button type="submit" disabled={createOrg.isPending}>
                {createOrg.isPending ? '创建中…' : '创建组织'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  )
}
