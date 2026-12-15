import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, FolderKanban, LayoutGrid, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { api } from '@allin-assets/api-client'
import { formatBytes } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import {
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

/** 组织总览：IDEA 外壳（左侧组织列表 + 中央列表页） */
export function OrgsPage() {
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
      navigate(`/o/${data.org.slug}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <>
      <div className="ide-stripe left">
        <button className="ide-sbtn on" title="组织总览">
          <LayoutGrid size={14} />
        </button>
      </div>

      <aside className="ide-tw left">
        <div className="ide-tw-head">组织</div>
        <div className="ide-tw-body">
          {orgs.length === 0 ? (
            <div className="ide-tw-empty">还没有加入组织</div>
          ) : (
            orgs.map((org) => (
              <Link key={org.slug} to={`/o/${org.slug}`} className="ide-tree-row">
                <span className="icn">
                  <FolderKanban size={13} />
                </span>
                <span className="fname">{org.name}</span>
                <span className="ide-rev-chip">{ROLE_LABEL[org.role]}</span>
              </Link>
            ))
          )}
        </div>
      </aside>

      <main className="ide-center">
        <div className="ide-tabs">
          <div className="ide-tab on">
            <LayoutGrid size={13} />
            <span className="tname">组织总览</span>
          </div>
        </div>
        <div className="ide-navbar">
          <div className="ide-crumbs">
            <b>组织总览</b>
          </div>
          <div className="ide-grow" />
          <button className="ide-btn primary sm" onClick={() => setOpen(true)}>
            <Plus size={12} /> 创建组织
          </button>
        </div>
        <div className="ide-editor">
          <div className="ide-page">
            <h1 className="ide-page-title">你的组织</h1>
            <p className="ide-page-sub">已加入 {orgs.length} 个组织，选择一个进入资产管理空间。</p>

            <div style={{ marginTop: 16 }}>
              {orgs.length === 0 ? (
                <div className="ide-empty">
                  <FolderKanban size={22} />
                  <div>还没有组织</div>
                  <div style={{ maxWidth: 380 }}>
                    创建第一个组织开始使用；创建者自动成为该组织的所有者，可以邀请成员并创建资产仓库。
                  </div>
                  <button className="ide-btn primary" onClick={() => setOpen(true)}>
                    <Plus size={12} /> 创建组织
                  </button>
                </div>
              ) : (
                <div className="ide-list">
                  {orgs.map((org) => (
                    <Link key={org.slug} to={`/o/${org.slug}`} className="ide-list-row">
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
                      <span className="ide-rev-chip">{ROLE_LABEL[org.role]}</span>
                      <ArrowRight size={13} className="ide-muted" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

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
    </>
  )
}
