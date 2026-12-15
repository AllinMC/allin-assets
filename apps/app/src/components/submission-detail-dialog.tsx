import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, GitMerge, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { ACTION_META, formatTime, STATUS_META } from '@/lib/format'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

export function SubmissionDetailDialog({
  open,
  onOpenChange,
  org,
  repo,
  submissionId,
  canReview,
  memberNames,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  org: string
  repo: string
  submissionId: string | null
  canReview: boolean
  memberNames: Map<string, string>
}) {
  const queryClient = useQueryClient()
  const [comment, setComment] = useState('')

  const detail = useQuery({
    queryKey: ['submission', org, repo, submissionId],
    queryFn: () => api.submission(org, repo, submissionId ?? ''),
    enabled: open && !!submissionId,
  })

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['submissions', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['submission', org, repo, submissionId] }),
      queryClient.invalidateQueries({ queryKey: ['repo', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['commits', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['tree', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['diff', org, repo] }),
    ])
  }

  const review = useMutation({
    mutationFn: (verdict: 'approve' | 'reject') =>
      api.review(org, repo, submissionId ?? '', {
        verdict,
        comment: comment.trim() || undefined,
      }),
    onSuccess: async (data) => {
      toast.success(data.submission.status === 'approved' ? '已通过审批单' : '已拒绝审批单')
      setComment('')
      await invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const merge = useMutation({
    mutationFn: () => api.merge(org, repo, submissionId ?? ''),
    onSuccess: async (data) => {
      toast.success(`已合并为 r${data.revision.number}`)
      await invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const data = detail.data
  const pending = review.isPending || merge.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 truncate">{data?.submission.title ?? '审批单'}</span>
            {data && (
              <Badge variant="outline" className={STATUS_META[data.submission.status].className}>
                {STATUS_META[data.submission.status].label}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            {data
              ? `基线 r${data.submission.baseRevision} · 作者 ${memberNames.get(data.submission.authorId) ?? data.submission.authorId.slice(0, 8)} · ${formatTime(data.submission.createdAt)}`
              : '正在读取审批单…'}
          </DialogDescription>
        </DialogHeader>

        {detail.isLoading && (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        )}

        {detail.isError && (
          <p className="text-sm text-destructive">加载失败：{(detail.error as Error).message}</p>
        )}

        {data && (
          <div className="flex flex-col gap-4">
            {data.submission.description && (
              <p className="text-sm text-muted-foreground">{data.submission.description}</p>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-medium text-muted-foreground">
                变更（{data.changes.length}）
              </div>
              <div className="flex flex-col gap-1 rounded-lg border bg-muted/20 p-1.5">
                {data.changes.map((change) => (
                  <div key={change.path} className="flex items-center gap-2 px-1.5 py-1">
                    <Badge variant="outline" className={ACTION_META[change.action].className}>
                      {ACTION_META[change.action].letter}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">{change.path}</span>
                    {change.sha256 && (
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {change.sha256.slice(0, 8)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-medium text-muted-foreground">
                评审记录（{data.reviews.length}）
              </div>
              {data.reviews.length === 0 ? (
                <p className="text-xs text-muted-foreground">还没有评审记录。</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {data.reviews.map((item) => (
                    <div key={item.id} className="rounded-lg border bg-muted/20 p-2.5 text-xs">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={
                            item.verdict === 'approve'
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                              : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                          }
                        >
                          {item.verdict === 'approve' ? '通过' : '拒绝'}
                        </Badge>
                        <span className="font-medium">
                          {memberNames.get(item.reviewerId) ?? item.reviewerId.slice(0, 8)}
                        </span>
                        <span className="ml-auto text-muted-foreground">
                          {formatTime(item.createdAt)}
                        </span>
                      </div>
                      {item.comment && (
                        <p className="mt-1.5 text-muted-foreground">{item.comment}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canReview && data.submission.status === 'in_review' && (
              <>
                <Separator />
                <div className="flex flex-col gap-2">
                  <Textarea
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    placeholder="评审意见（可选）…"
                    rows={2}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="outline"
                      disabled={pending}
                      onClick={() => review.mutate('reject')}
                    >
                      <X />
                      拒绝
                    </Button>
                    <Button disabled={pending} onClick={() => review.mutate('approve')}>
                      <Check />
                      通过
                    </Button>
                  </div>
                </div>
              </>
            )}

            {canReview && data.submission.status === 'approved' && (
              <>
                <Separator />
                <DialogFooter>
                  <Button disabled={pending} onClick={() => merge.mutate()}>
                    <GitMerge />
                    合并到主线
                  </Button>
                </DialogFooter>
              </>
            )}

            {!canReview && data.submission.status === 'in_review' && (
              <p className="text-xs text-muted-foreground">等待评审员审批。</p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
