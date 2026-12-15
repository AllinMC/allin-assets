import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, FolderKanban, Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import { BlurFade } from '@/components/ui/blur-fade'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DotPattern } from '@/components/ui/dot-pattern'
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

const orgSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,31}$/, '小写字母 / 数字 / 连字符，2~32 位'),
  name: z.string().min(1, '请输入组织名称').max(128, '最多 128 个字符'),
})
type OrgValues = z.infer<typeof orgSchema>

export function OrgsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me })
  const orgsQuery = useQuery({ queryKey: ['orgs'], queryFn: api.orgs })
  const orgs = orgsQuery.data?.items ?? []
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
      navigate(`/o/${data.org.slug}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <div className="flex flex-col gap-6">
      <BlurFade>
        <div className="relative overflow-hidden rounded-2xl border bg-card/60 p-6 backdrop-blur md:p-8">
          <DotPattern className="pointer-events-none absolute inset-0 size-full text-foreground/[0.05] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full border bg-background/50 px-2.5 py-0.5 text-[11px] text-muted-foreground">
                <Sparkles className="size-3 text-violet-400" />
                欢迎回来，{meQuery.data?.user.displayName ?? '…'}
              </span>
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">你的组织</h1>
              <p className="text-sm text-muted-foreground">
                已加入 <NumberTicker value={orgs.length} className="text-foreground font-medium" />{' '}
                个组织，选择一个进入资产管理空间。
              </p>
            </div>

            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="lg">
                  <Plus />
                  创建组织
                </Button>
              </DialogTrigger>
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
                    <Input
                      id="org-name"
                      placeholder="例如：AllinMC 美术组"
                      {...form.register('name')}
                    />
                    {form.formState.errors.name && (
                      <p className="text-xs text-destructive">
                        {form.formState.errors.name.message}
                      </p>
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
                      <p className="text-xs text-destructive">
                        {form.formState.errors.slug.message}
                      </p>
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
          </div>
        </div>
      </BlurFade>

      {orgs.length === 0 ? (
        <BlurFade delay={0.08}>
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed bg-card/40 px-6 py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-xl border bg-muted/40">
              <FolderKanban className="size-5 text-violet-400" />
            </span>
            <div className="text-sm font-medium">还没有组织</div>
            <p className="max-w-sm text-xs text-muted-foreground">
              创建第一个组织开始使用；创建者自动成为该组织的所有者，可以邀请成员并创建资产仓库。
            </p>
            <Button
              className="mt-2"
              onClick={() => {
                setOpen(true)
              }}
            >
              <Plus />
              创建组织
            </Button>
          </div>
        </BlurFade>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {orgs.map((org, index) => (
            <BlurFade key={org.slug} delay={0.06 + index * 0.05} className="h-full">
              <Link to={`/o/${org.slug}`} className="block h-full">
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
                          <FolderKanban className="size-5 text-violet-400" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-medium leading-tight">{org.name}</div>
                          <div className="truncate font-mono text-xs text-muted-foreground">
                            /{org.slug}
                          </div>
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className="shrink-0 border-violet-500/30 bg-violet-500/10 text-violet-300"
                      >
                        {ROLE_LABEL[org.role]}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                      <div className="rounded-lg border bg-background/40 px-2.5 py-2">
                        <div>单对象上限</div>
                        <div className="mt-0.5 font-medium text-foreground">
                          {org.quotaObjectSize === null ? '不限' : formatBytes(org.quotaObjectSize)}
                        </div>
                      </div>
                      <div className="rounded-lg border bg-background/40 px-2.5 py-2">
                        <div>容量上限</div>
                        <div className="mt-0.5 font-medium text-foreground">
                          {org.quotaStorage === null ? '不限' : formatBytes(org.quotaStorage)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
                      <span>进入组织</span>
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
