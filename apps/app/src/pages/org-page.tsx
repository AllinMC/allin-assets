import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Boxes, FolderGit2, Gauge, History, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { api, ApiError } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { can } from '@/lib/permissions'
import { RoleBadge } from '@/components/app-shell'
import { StatCard } from '@/components/stat-card'
import { BlurFade } from '@/components/ui/blur-fade'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MagicCard } from '@/components/ui/magic-card'
import { NumberTicker } from '@/components/ui/number-ticker'
import { Skeleton } from '@/components/ui/skeleton'

const repoSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,31}$/, '小写字母 / 数字 / 连字符，2~32 位'),
  name: z.string().min(1, '请输入仓库名称').max(128, '最多 128 个字符'),
})
type RepoValues = z.infer<typeof repoSchema>

export function OrgPage() {
  const { org: orgSlug = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)

  const orgQuery = useQuery({
    queryKey: ['org', orgSlug],
    queryFn: () => api.org(orgSlug),
    enabled: !!orgSlug,
  })
  const reposQuery = useQuery({
    queryKey: ['repos', orgSlug],
    queryFn: () => api.repos(orgSlug),
    enabled: !!orgSlug,
  })

  const form = useForm<RepoValues>({
    resolver: zodResolver(repoSchema),
    defaultValues: { slug: '', name: '' },
  })

  const createRepo = useMutation({
    mutationFn: (values: RepoValues) => api.createRepo(orgSlug, values),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['repos', orgSlug] })
      toast.success(`已创建仓库 ${data.repo.name}`)
      setOpen(false)
      form.reset()
      navigate(`/o/${orgSlug}/r/${data.repo.slug}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })

  if (orgQuery.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      </div>
    )
  }

  if (orgQuery.isError || !orgQuery.data) {
    const notFound = orgQuery.error instanceof ApiError && orgQuery.error.status === 404
    const message = notFound
      ? '组织不存在，或你没有访问权限'
      : ((orgQuery.error as Error | null)?.message ?? '加载失败')
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-destructive">{message}</p>
        <Button asChild variant="outline" size="sm">
          <Link to="/">
            <ArrowLeft />
            返回组织总览
          </Link>
        </Button>
      </div>
    )
  }

  const org = orgQuery.data.org
  const role = orgQuery.data.role
  const repos = reposQuery.data?.items ?? []
  const totalRevisions = repos.reduce((sum, repo) => sum + repo.latestRevision, 0)
  const canCreate = can(role, 'repo.create')

  return (
    <div className="flex flex-col gap-6">
      <BlurFade>
        <div className="flex flex-col gap-4">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Link to="/" className="hover:text-foreground">
              组织总览
            </Link>
            <span>/</span>
            <span className="text-foreground">{org.name}</span>
          </nav>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{org.name}</h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span className="font-mono">/{org.slug}</span>
                <RoleBadge role={role} />
              </div>
            </div>

            {canCreate && (
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                  <Button size="lg">
                    <Plus />
                    创建仓库
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>创建仓库</DialogTitle>
                    <DialogDescription>
                      仓库是组织下的资产项目库；同一组织内权限共享（组织级权限）。
                    </DialogDescription>
                  </DialogHeader>
                  <form
                    className="flex flex-col gap-4"
                    onSubmit={form.handleSubmit((values) => createRepo.mutate(values))}
                  >
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="repo-name">仓库名称</Label>
                      <Input
                        id="repo-name"
                        placeholder="例如：主城美术资源"
                        {...form.register('name')}
                      />
                      {form.formState.errors.name && (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.name.message}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="repo-slug">Slug</Label>
                      <Input
                        id="repo-slug"
                        placeholder="props"
                        className="font-mono"
                        {...form.register('slug')}
                      />
                      {form.formState.errors.slug && (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.slug.message}
                        </p>
                      )}
                    </div>
                    <DialogFooter>
                      <Button type="submit" disabled={createRepo.isPending}>
                        {createRepo.isPending ? '创建中…' : '创建仓库'}
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </div>
      </BlurFade>

      <div className="grid gap-3 sm:grid-cols-3">
        <BlurFade delay={0.05}>
          <StatCard
            icon={FolderGit2}
            label="仓库"
            value={
              <NumberTicker
                value={repos.length}
                className="text-2xl font-semibold tracking-tight"
              />
            }
          />
        </BlurFade>
        <BlurFade delay={0.1}>
          <StatCard
            icon={History}
            label="累计修订"
            value={
              <NumberTicker
                value={totalRevisions}
                className="text-2xl font-semibold tracking-tight"
              />
            }
          />
        </BlurFade>
        <BlurFade delay={0.15}>
          <StatCard
            icon={Gauge}
            label="容量上限"
            value={org.quotaStorage === null ? '不限' : formatBytes(org.quotaStorage)}
            hint={
              org.quotaObjectSize === null
                ? '单对象大小不限'
                : `单对象上限 ${formatBytes(org.quotaObjectSize)}`
            }
          />
        </BlurFade>
      </div>

      {repos.length === 0 ? (
        <BlurFade delay={0.1}>
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed bg-card/40 px-6 py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-xl border bg-muted/40">
              <Boxes className="size-5 text-violet-400" />
            </span>
            <div className="text-sm font-medium">还没有仓库</div>
            <p className="max-w-sm text-xs text-muted-foreground">
              创建第一个仓库，上传贴图、模型、音频等资产并提交审批。
            </p>
            {canCreate && (
              <Button className="mt-1" onClick={() => setOpen(true)}>
                <Plus />
                创建仓库
              </Button>
            )}
          </div>
        </BlurFade>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {repos.map((repo, index) => (
            <BlurFade key={repo.slug} delay={0.08 + index * 0.05} className="h-full">
              <Link to={`/o/${orgSlug}/r/${repo.slug}`} className="block h-full">
                <MagicCard
                  className="h-full rounded-2xl"
                  gradientColor="#7c3aed"
                  gradientOpacity={0.16}
                  gradientFrom="#a78bfa"
                  gradientTo="#f0abfc"
                >
                  <div className="flex h-full flex-col gap-4 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-muted/40">
                          <Boxes className="size-5 text-violet-400" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-medium leading-tight">{repo.name}</div>
                          <div className="truncate font-mono text-xs text-muted-foreground">
                            /{repo.slug}
                          </div>
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className="shrink-0 border-violet-500/30 bg-violet-500/10 font-mono text-violet-300"
                      >
                        r{repo.latestRevision}
                      </Badge>
                    </div>
                    <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
                      <span>浏览文件 / 提交 / 审批</span>
                      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </div>
                </MagicCard>
              </Link>
            </BlurFade>
          ))}
        </div>
      )}
    </div>
  )
}
