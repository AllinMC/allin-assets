import { Clock, GitCommitHorizontal } from 'lucide-react'
import type { Revision } from '@/lib/api'
import { formatTime } from '@/lib/format'
import { BlurFade } from '@/components/ui/blur-fade'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

/** 仓库 · 修订历史 tab */
export function RepoCommitsTab({
  revisions,
  authorNames,
  onViewRevision,
}: {
  revisions: Revision[]
  authorNames: Map<string, string>
  onViewRevision: (rev: number) => void
}) {
  if (revisions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-card/40 py-14 text-center">
        <GitCommitHorizontal className="size-8 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">还没有修订记录。</p>
      </div>
    )
  }

  const latest = revisions[0]?.number

  return (
    <div className="flex flex-col gap-2.5">
      {revisions.map((revision, index) => (
        <BlurFade key={revision.id} delay={Math.min(index * 0.04, 0.3)}>
          <Card className="flex flex-row flex-wrap items-center gap-3 px-4 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-gradient-to-br from-violet-500/25 to-fuchsia-500/15 font-mono text-xs font-semibold text-violet-200">
              r{revision.number}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium">{revision.message}</span>
                {revision.number === latest && (
                  <Badge
                    variant="outline"
                    className="border-violet-500/30 bg-violet-500/10 text-[10px] text-violet-300"
                  >
                    最新
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span>{authorNames.get(revision.authorId) ?? revision.authorId.slice(0, 8)}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3" />
                  {formatTime(revision.createdAt)}
                </span>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => onViewRevision(revision.number)}>
              查看文件
            </Button>
          </Card>
        </BlurFade>
      ))}
    </div>
  )
}
