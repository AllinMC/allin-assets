import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { api } from '@allin-assets/api-client'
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

const repoFormSchema = z.object({
  name: z.string().min(1, '请输入仓库名称').max(128, '最多 128 个字符'),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,31}$/, '小写字母 / 数字 / 连字符，2~32 位'),
})
type RepoFormValues = z.infer<typeof repoFormSchema>

/** 新建仓库弹窗：在当前组织内创建仓库，成功后刷新抽屉仓库列表 */
export function CreateRepoDialog({
  open,
  onOpenChange,
  org,
  orgName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  org: string
  orgName?: string
}) {
  const queryClient = useQueryClient()
  const [submitError, setSubmitError] = useState<string | null>(null)

  const form = useForm<RepoFormValues>({
    resolver: zodResolver(repoFormSchema),
    defaultValues: { name: '', slug: '' },
  })

  const createRepo = useMutation({
    mutationFn: (values: RepoFormValues) => api.createRepo(org, values),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['repos', org] })
      toast.success(`已创建仓库 ${data.repo.name}`)
      form.reset()
      setSubmitError(null)
      onOpenChange(false)
    },
    onError: (error: Error) => {
      setSubmitError(error.message)
      toast.error(error.message)
    },
  })

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      form.reset()
      setSubmitError(null)
    }
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>新建仓库</DialogTitle>
          <DialogDescription>
            在 {orgName ? `${orgName}（${org}）` : org}{' '}
            下创建资产仓库；创建后即可上传素材并提交审批。
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit((values) => {
            setSubmitError(null)
            createRepo.mutate(values)
          })}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-name">仓库名称</Label>
            <Input id="repo-name" placeholder="例如：角色模型库" {...form.register('name')} />
            {form.formState.errors.name && (
              <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="repo-slug">Slug</Label>
            <Input
              id="repo-slug"
              placeholder="characters"
              className="font-mono"
              {...form.register('slug')}
            />
            {form.formState.errors.slug && (
              <p className="text-xs text-destructive">{form.formState.errors.slug.message}</p>
            )}
          </div>
          {submitError && <p className="text-xs text-destructive">{submitError}</p>}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={createRepo.isPending}
            >
              取消
            </Button>
            <Button type="submit" disabled={createRepo.isPending}>
              {createRepo.isPending ? '创建中…' : '创建仓库'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
