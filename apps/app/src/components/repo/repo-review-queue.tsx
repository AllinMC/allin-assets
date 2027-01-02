import { useState } from 'react'
import type { Submission } from '@allin-assets/api-client'
import { Badge, Button, cn } from '@allin-assets/ui'
import { formatTime, STATUS_META } from '@/lib/format'

/** 提交与审批工具窗口：审批单队列 */
export function RepoReviewQueue({
  submissions,
  selectedId,
  authorNames,
  onSelect,
}: {
  submissions: Submission[]
  selectedId: string | null
  authorNames: Map<string, string>
  onSelect: (id: string) => void
}) {
  const [filter, setFilter] = useState<'all' | 'in_review'>('all')
  const pendingCount = submissions.filter((item) => item.status === 'in_review').length
  const visible = submissions.filter((item) => filter === 'all' || item.status === 'in_review')

  return (
    <div>
      <div className="ide-fbar">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className={cn('ide-fchip', filter === 'all' && 'on')}
          onClick={() => setFilter('all')}
        >
          全部 <span className="n">{submissions.length}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className={cn('ide-fchip', filter === 'in_review' && 'on')}
          onClick={() => setFilter('in_review')}
        >
          待处理 <span className="n">{pendingCount}</span>
        </Button>
      </div>
      {visible.length === 0 ? (
        <div className="ide-tw-empty">
          {submissions.length === 0 ? '还没有审批单' : '没有待处理的审批单'}
        </div>
      ) : (
        visible.map((submission) => (
          <Button
            key={submission.id}
            type="button"
            variant="ghost"
            className={cn('ide-qitem', selectedId === submission.id && 'on')}
            onClick={() => onSelect(submission.id)}
          >
            <span className="ide-qtop">
              <span className="ide-qtitle">{submission.title}</span>
              <Badge variant="outline" className={STATUS_META[submission.status].className}>
                {STATUS_META[submission.status].label}
              </Badge>
            </span>
            <span className="ide-qmeta">
              {authorNames.get(submission.authorId) ?? submission.authorId.slice(0, 8)} · 基线 r
              {submission.baseRevision}
            </span>
            <span className="ide-qmeta">{formatTime(submission.createdAt)}</span>
          </Button>
        ))
      )}
    </div>
  )
}
