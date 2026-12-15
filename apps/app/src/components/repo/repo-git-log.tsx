import { GitBranch } from 'lucide-react'
import type { Revision } from '@allin-assets/api-client'
import { formatTime } from '@/lib/format'
import { cn } from '@allin-assets/ui'

/**
 * 版本控制工具窗口：线性修订图谱 + 提交日志。
 * MVP 只有单线修订历史（无分支），这里以 main 主线展示。
 */
export function RepoGitLog({
  revisions,
  latestRevision,
  selectedCommit,
  authorNames,
  onSelect,
}: {
  revisions: Revision[]
  latestRevision: number
  selectedCommit: number | null
  authorNames: Map<string, string>
  onSelect: (number: number) => void
}) {
  return (
    <div>
      <div className="ide-git-head">
        <GitBranch size={12} />
        <b>main</b>
        <span className="ide-muted" style={{ fontSize: 10.5 }}>
          主线程
        </span>
        <span className="ide-rev-chip auto">r{latestRevision}</span>
      </div>
      {revisions.length === 0 ? (
        <div className="ide-tw-empty">还没有修订</div>
      ) : (
        <div className="ide-git-log">
          {revisions.map((revision) => (
            <button
              key={revision.id}
              className={cn('ide-gl-item', selectedCommit === revision.number && 'on')}
              onClick={() => onSelect(revision.number)}
            >
              <span className="ide-gl-rail">
                <span className="ide-gl-dot" />
              </span>
              <span className="ide-gl-body">
                <span className="ide-gl-title">
                  r{revision.number} · {revision.message || '（无提交说明）'}
                </span>
                <div className="ide-gl-meta">
                  {authorNames.get(revision.authorId) ?? revision.authorId.slice(0, 8)} ·{' '}
                  {formatTime(revision.createdAt)}
                </div>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
