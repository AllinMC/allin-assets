import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, LockOpen, Unlock } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@allin-assets/api-client'
import { formatTime } from '@/lib/format'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@allin-assets/ui'

/** 文件锁弹窗：查看有效锁、加锁（需 repo.write）、解锁（持锁人或 lock.force） */
export function LocksDialog({
  open,
  onOpenChange,
  org,
  repo,
  selectedPath,
  canWrite,
  canForce,
  currentUserId,
  memberNames,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  org: string
  repo: string
  selectedPath?: string | null
  canWrite: boolean
  canForce: boolean
  currentUserId?: string
  memberNames: Map<string, string>
}) {
  const queryClient = useQueryClient()
  const [path, setPath] = useState('')

  useEffect(() => {
    if (open) setPath(selectedPath ?? '')
  }, [open, selectedPath])

  const locksQuery = useQuery({
    queryKey: ['locks', org, repo],
    queryFn: () => api.locks(org, repo),
    enabled: open && !!org && !!repo,
  })
  const locks = locksQuery.data?.items ?? []

  const addLock = useMutation({
    mutationFn: () => api.addLock(org, repo, path.trim()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['locks', org, repo] })
      toast.success(`已锁定 ${path.trim()}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const releaseLock = useMutation({
    mutationFn: (id: string) => api.releaseLock(org, repo, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['locks', org, repo] })
      toast.success('已解锁')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!path.trim() || addLock.isPending) return
    addLock.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock size={16} /> 文件锁
          </DialogTitle>
          <DialogDescription>
            路径级独占锁：锁定后他人无法提交或合并该路径，默认 24 小时后自动过期。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          {locksQuery.isLoading ? (
            <div className="py-6 text-center text-xs text-muted-foreground">正在加载文件锁…</div>
          ) : locks.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 py-6 text-center text-xs text-muted-foreground">
              <LockOpen size={18} />
              当前没有生效的文件锁
            </div>
          ) : (
            locks.map((lock) => {
              const mine = lock.holderId === currentUserId
              const canRelease = canWrite && (mine || canForce)
              return (
                <div
                  key={lock.id}
                  className="flex items-center gap-2 rounded-md border bg-background/60 px-2.5 py-2"
                >
                  <Lock size={13} className="shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-xs">{lock.path}</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {memberNames.get(lock.holderId) ?? lock.holderId.slice(0, 8)}
                      {mine ? '（我）' : ''} · 到期 {formatTime(lock.expiresAt)}
                    </div>
                  </div>
                  {canRelease && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={releaseLock.isPending}
                      onClick={() => releaseLock.mutate(lock.id)}
                    >
                      <Unlock size={12} /> 解锁
                    </Button>
                  )}
                </div>
              )
            })
          )}
        </div>

        {canWrite ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-2 border-t pt-3">
            <Label htmlFor="lock-path">加锁路径</Label>
            <div className="flex gap-2">
              <Input
                id="lock-path"
                className="font-mono"
                placeholder="例如：textures/wood.svg"
                value={path}
                onChange={(event) => setPath(event.target.value)}
              />
              <Button type="submit" disabled={!path.trim() || addLock.isPending}>
                {addLock.isPending ? '加锁中…' : '加锁'}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              默认填入当前选中的文件；也可以手动输入仓库内的文件路径。
            </p>
          </form>
        ) : (
          <p className="border-t pt-3 text-[11px] text-muted-foreground">
            你的角色只能查看文件锁，不能加锁或解锁。
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
