import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderKanban, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { api } from '@allin-assets/api-client'
import {
  BlurFade,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@allin-assets/ui'

const orgSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,31}$/, '小写字母 / 数字 / 连字符，2~32 位'),
  name: z.string().min(1, '请输入组织名称').max(128, '最多 128 个字符'),
})
type OrgValues = z.infer<typeof orgSchema>

/** 根入口：已加入组织时默认进入第一个组织首页；没有组织时先创建组织 */
export function HomePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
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
      navigate(`/${data.org.slug}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })

  if (orgsQuery.isLoading) {
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <span className="ide-hint">正在进入组织首页…</span>
          </div>
        </div>
      </main>
    )
  }

  if (orgs.length > 0) return <Navigate to={`/${orgs[0]!.slug}`} replace />

  return (
    <main className="ide-center">
      <div className="ide-editor">
        <div className="ide-page">
          <BlurFade>
            <div className="ide-page-head">
              <div>
                <h1 className="ide-page-title">创建第一个组织</h1>
                <p className="ide-page-sub">加入或创建组织后，即可进入组织首页管理仓库与成员。</p>
              </div>
              <Button onClick={() => setOpen(true)}>
                <Plus size={14} /> 创建组织
              </Button>
            </div>
          </BlurFade>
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
