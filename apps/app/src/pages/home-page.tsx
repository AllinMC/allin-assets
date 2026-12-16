import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Boxes, FolderKanban, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { api } from '@allin-assets/api-client'
import { formatBytes } from '@/lib/format'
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

/** 首页概览 home：组织与当前组织仓库的数据总览（仓库入口先到仓库概览，而非直接进工作台） */
export function HomePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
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
  const [open, setOpen] = useState(false)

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
                    查看组织、仓库与资产数据；在侧栏选择仓库查看仓库概览，再从概览进入仓库资源。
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
          ) : (
            <>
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
              </BlurFade>

              <BlurFade delay={0.07}>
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
                          单对象{' '}
                          {org.quotaObjectSize === null ? '不限' : formatBytes(org.quotaObjectSize)}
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
              </BlurFade>

              {currentOrg && (
                <BlurFade delay={0.1}>
                  <section className="ov-section">
                    <div className="ov-section-head">
                      <h2>当前组织仓库</h2>
                      <span className="ov-section-sub">
                        {currentOrg.name} · 点击仓库查看仓库概览
                      </span>
                    </div>
                    {reposQuery.isLoading ? (
                      <div className="ov-empty">正在加载仓库…</div>
                    ) : repos.length === 0 ? (
                      <div className="ov-empty">当前组织还没有仓库</div>
                    ) : (
                      <div className="ov-repo-grid">
                        {repos.map((repo, index) => (
                          <Link
                            key={repo.id}
                            to={`/${currentOrg.slug}/${repo.slug}`}
                            className="ov-repo-card"
                          >
                            {index === 0 && (
                              <BorderBeam
                                size={70}
                                duration={11}
                                colorFrom="#3871e1"
                                colorTo="#8b5cf6"
                              />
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
                              /{currentOrg.slug}/{repo.slug}
                            </div>
                            <div className="ov-repo-foot">
                              <span>查看仓库概览</span>
                              <ArrowRight size={13} />
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </section>
                </BlurFade>
              )}
            </>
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
