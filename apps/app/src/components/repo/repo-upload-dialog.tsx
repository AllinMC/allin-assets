import { useEffect } from 'react'
import { loadSession, useDraftStatus } from '@/lib/draft-session'
import { staging } from '@/lib/staging'
import { Dialog, DialogContent, DialogTitle } from '@allin-assets/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@allin-assets/api-client'
import { NewSubmissionDialog } from '@/components/new-submission-dialog'

/** 仓库上传并提交（创建审批单）弹窗：自动读取最新修订与已有路径，提交后刷新仓库相关缓存 */
export function RepoUploadDialog({
  open,
  onOpenChange,
  org,
  repo,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  org: string
  repo: string
  onCreated?: () => void
}) {
  const queryClient = useQueryClient()
  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org, repo),
    enabled: !!org && !!repo,
  })
  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const treeQuery = useQuery({
    queryKey: ['tree', org, repo, latest],
    queryFn: () => api.tree(org, repo, latest),
    enabled: !!org && !!repo && latest > 0,
  })
  const existingPaths = new Set((treeQuery.data?.entries ?? []).map((entry) => entry.path))

  const handleCreated = () => {
    void queryClient.invalidateQueries({ queryKey: ['repo', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['tree', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['submissions', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['commits', org, repo] })
    void queryClient.invalidateQueries({ queryKey: ['diff', org, repo] })
    onCreated?.()
  }

  const me = useQuery({ queryKey: ['me'], queryFn: api.me, enabled: open })
  const local = useDraftStatus()
  const key = me.data && repoQuery.data ? me.data.user.id + ':' + repoQuery.data.repo.id : ''
  useEffect(() => {
    if (!open || !key) return
    let alive = true
    const scope = org + '/' + repo
    void loadSession(key, scope).then((session) => {
      if (alive) staging.restore(scope, key, session.snapshot)
    })
    return () => {
      alive = false
    }
  }, [key, open, org, repo])
  if (!open) return null
  if (
    local?.key !== key ||
    staging.scope() !== org + '/' + repo ||
    !local?.loaded ||
    treeQuery.isLoading ||
    treeQuery.isError
  )
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>上传素材</DialogTitle>
          {local?.error ?? (treeQuery.isError ? '目录加载失败，请刷新后重试' : '正在准备暂存区…')}
        </DialogContent>
      </Dialog>
    )
  return (
    <NewSubmissionDialog
      open={open}
      onOpenChange={onOpenChange}
      org={org}
      repo={repo}
      latestRevision={latest}
      existingPaths={existingPaths}
      onCreated={handleCreated}
    />
  )
}
