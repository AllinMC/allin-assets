import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, GitMerge, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, type SubmissionDetail } from '@allin-assets/api-client'
import { Badge, Button, Textarea } from '@allin-assets/ui'
import { ACTION_META, formatTime, STATUS_META } from '@/lib/format'

/** 审批单详情视图（中央编辑区） */
export function RepoReviewView({
  org,
  repo,
  detail,
  canReview,
  memberNames,
}: {
  org: string
  repo: string
  detail: SubmissionDetail
  canReview: boolean
  memberNames: Map<string, string>
}) {
  const queryClient = useQueryClient()
  const [comment, setComment] = useState('')
  const { submission, changes, reviews } = detail
  const status = submission.status
  const authorName = memberNames.get(submission.authorId) ?? submission.authorId.slice(0, 8)

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['submissions', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['submission', org, repo, submission.id] }),
      queryClient.invalidateQueries({ queryKey: ['repo', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['commits', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['tree', org, repo] }),
      queryClient.invalidateQueries({ queryKey: ['diff', org, repo] }),
    ])
  }

  const review = useMutation({
    mutationFn: (verdict: 'approve' | 'reject') =>
      api.review(org, repo, submission.id, {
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
    mutationFn: () => api.merge(org, repo, submission.id),
    onSuccess: async (data) => {
      toast.success(`已合并为 r${data.revision.number}`)
      await invalidate()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const pending = review.isPending || merge.isPending

  return (
    <div className="ide-rv">
      <div className="ide-rv-title">
        <h1>{submission.title}</h1>
        <Badge variant="outline" className={STATUS_META[status].className}>
          {STATUS_META[status].label}
        </Badge>
        <span className="ide-rv-id">#{submission.id.slice(0, 10)}</span>
      </div>
      <div className="ide-rv-sub">
        提交人 {authorName} · 基线 r{submission.baseRevision} · {formatTime(submission.createdAt)}
      </div>
      {submission.description && <p className="ide-rv-desc">{submission.description}</p>}

      <div className="ide-sect">
        变更 <span className="cnt">{changes.length}</span>
      </div>
      <div className="ide-chg-wrap">
        {changes.map((change) => (
          <div className="ide-chg-item" key={change.path}>
            <Badge variant="outline" className={ACTION_META[change.action].className}>
              {ACTION_META[change.action].letter}
            </Badge>
            <span className="ide-mono">{change.path}</span>
            <span className="ide-grow" />
            {change.sha256 && (
              <span className="ide-mono ide-muted" style={{ fontSize: 10 }}>
                {change.sha256.slice(0, 8)}
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="ide-sect">
        评审 <span className="cnt">{reviews.length}</span>
      </div>
      {reviews.length === 0 ? (
        <div className="ide-hint">还没有评审记录，等待评审。</div>
      ) : (
        reviews.map((item) => (
          <div key={item.id} className="ide-review-note" style={{ alignItems: 'flex-start' }}>
            <Badge
              variant="outline"
              className={item.verdict === 'approve' ? 'ide-chip approved' : 'ide-chip rejected'}
            >
              {item.verdict === 'approve' ? '通过' : '拒绝'}
            </Badge>
            <span style={{ fontWeight: 600 }}>
              {memberNames.get(item.reviewerId) ?? item.reviewerId.slice(0, 8)}
            </span>
            <span className="ide-muted">{formatTime(item.createdAt)}</span>
            {item.comment && <span className="ide-muted">· {item.comment}</span>}
          </div>
        ))
      )}

      {canReview && status === 'in_review' && (
        <>
          <div className="ide-sect" style={{ marginBottom: 4 }}>
            评审意见
          </div>
          <Textarea
            className="ide-cmt"
            placeholder="写下评审意见（可选）…"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <div className="ide-rv-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => review.mutate('reject')}
            >
              <X size={12} /> 拒绝
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={pending}
              onClick={() => review.mutate('approve')}
            >
              <Check size={12} /> 通过
            </Button>
          </div>
        </>
      )}

      {canReview && status === 'approved' && (
        <div className="ide-rv-actions">
          <Button type="button" size="sm" disabled={pending} onClick={() => merge.mutate()}>
            <GitMerge size={12} /> 合并到主线
          </Button>
        </div>
      )}

      {!canReview && status === 'in_review' && (
        <div className="ide-hint" style={{ marginTop: 12 }}>
          等待评审员审批。
        </div>
      )}
    </div>
  )
}
