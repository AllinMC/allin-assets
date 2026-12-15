import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Boxes, FolderGit2, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { api, ApiError } from '@allin-assets/api-client'
import { formatBytes } from '@/lib/format'
import { can, ROLE_LABEL } from '@/lib/permissions'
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

const repoSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,31}$/, '小写字母 / 数字 / 连字符，2~32 位'),
  name: z.string().min(1, '请输入仓库名称').max(128, '最多 128 个字符'),
})
type RepoValues = z.infer<typeof repoSchema>

/** 组织页：左侧仓库列表 + 中央概览 */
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
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <span className="ide-hint">正在加载组织…</span>
          </div>
        </div>
      </main>
    )
  }

  if (orgQuery.isError || !orgQuery.data) {
    const notFound = orgQuery.error instanceof ApiError && orgQuery.error.status === 404
    const message = notFound
      ? '组织不存在，或你没有访问权限'
      : ((orgQuery.error as Error | null)?.message ?? '加载失败')
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <p className="text-sm text-destructive">{message}</p>
            <p className="ide-hint" style={{ marginTop: 8 }}>
              <Link to="/" style={{ color: 'var(--ide-link)' }}>
                ← 返回组织总览
              </Link>
            </p>
          </div>
        </div>
      </main>
    )
  }

  const org = orgQuery.data.org
  const role = orgQuery.data.role
  const repos = reposQuery.data?.items ?? []
  const totalRevisions = repos.reduce((sum, repo) => sum + repo.latestRevision, 0)
  const canCreate = can(role, 'repo.create')

  return (
    <>
      <div className="ide-stripe left">
        <button className="ide-sbtn on" title="组织">
          <FolderGit2 size={14} />
        </button>
      </div>

      <aside className="ide-tw left">
        <div className="ide-tw-head">
          <span>仓库</span>
          <span className="ide-rev-chip auto">{repos.length}</span>
        </div>
        <div className="ide-tw-body">
          {repos.length === 0 ? (
            <div className="ide-tw-empty">还没有仓库</div>
          ) : (
            repos.map((repo) => (
              <Link key={repo.slug} to={`/o/${orgSlug}/r/${repo.slug}`} className="ide-tree-row">
                <span className="icn">
                  <Boxes size={13} />
                </span>
                <span className="fname">{repo.name}</span>
                <span className="ide-rev-chip">r{repo.latestRevision}</span>
              </Link>
            ))
          )}
        </div>
      </aside>

      <main className="ide-center">
        <div className="ide-tabs">
          <div className="ide-tab on">
            <FolderGit2 size={13} />
            <span className="tname">{org.name}</span>
          </div>
        </div>
        <div className="ide-navbar">
          <div className="ide-crumbs">
            <Link to="/">组织总览</Link>
            <span className="csep">›</span>
            <b>{org.name}</b>
          </div>
          <div className="ide-grow" />
          {canCreate && (
            <button className="ide-btn primary sm" onClick={() => setOpen(true)}>
              <Plus size={12} /> 创建仓库
            </button>
          )}
        </div>
        <div className="ide-editor">
          <div className="ide-page">
            <h1 className="ide-page-title">{org.name}</h1>
            <div className="ide-page-sub" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="ide-mono">/{org.slug}</span>
              <span className="ide-chip draft">{ROLE_LABEL[role]}</span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 8,
                marginTop: 16,
              }}
            >
              <div className="ide-card">
                <div className="ide-muted" style={{ fontSize: 10.5 }}>
                  仓库
                </div>
                <div style={{ fontSize: 20, fontWeight: 600, marginTop: 2 }}>{repos.length}</div>
              </div>
              <div className="ide-card">
                <div className="ide-muted" style={{ fontSize: 10.5 }}>
                  累计修订
                </div>
                <div style={{ fontSize: 20, fontWeight: 600, marginTop: 2 }}>{totalRevisions}</div>
              </div>
              <div className="ide-card">
                <div className="ide-muted" style={{ fontSize: 10.5 }}>
                  容量上限
                </div>
                <div style={{ fontSize: 20, fontWeight: 600, marginTop: 2 }}>
                  {org.quotaStorage === null ? '不限' : formatBytes(org.quotaStorage)}
                </div>
                <div className="ide-hint" style={{ fontSize: 10 }}>
                  {org.quotaObjectSize === null
                    ? '单对象大小不限'
                    : `单对象上限 ${formatBytes(org.quotaObjectSize)}`}
                </div>
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              {repos.length === 0 ? (
                <div className="ide-empty">
                  <Boxes size={22} />
                  <div>还没有仓库</div>
                  <div style={{ maxWidth: 360 }}>
                    创建第一个仓库，上传贴图、模型、音频等资产并提交审批。
                  </div>
                  {canCreate && (
                    <button className="ide-btn primary" onClick={() => setOpen(true)}>
                      <Plus size={12} /> 创建仓库
                    </button>
                  )}
                </div>
              ) : (
                <div className="ide-list">
                  {repos.map((repo) => (
                    <Link
                      key={repo.slug}
                      to={`/o/${orgSlug}/r/${repo.slug}`}
                      className="ide-list-row"
                    >
                      <Boxes size={14} className="ide-muted" />
                      <div>
                        <div className="ide-list-title">{repo.name}</div>
                        <div className="ide-list-sub">/{repo.slug}</div>
                      </div>
                      <div className="ide-list-meta">最新修订</div>
                      <span className="ide-rev-chip">r{repo.latestRevision}</span>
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
              <Input id="repo-name" placeholder="例如：主城美术资源" {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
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
                <p className="text-xs text-destructive">{form.formState.errors.slug.message}</p>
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
    </>
  )
}
