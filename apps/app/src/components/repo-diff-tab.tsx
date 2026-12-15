import { useQuery } from '@tanstack/react-query'
import { GitCompare } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { ACTION_META, formatBytes } from '@/lib/format'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

/** 仓库 · 差异 tab：两个修订之间的 add / modify / delete */
export function RepoDiffTab({
  org,
  repo,
  latestRevision,
}: {
  org: string
  repo: string
  latestRevision: number
}) {
  const [from, setFrom] = useState(Math.max(latestRevision - 1, 0))
  const [to, setTo] = useState(latestRevision)

  useEffect(() => {
    setFrom(Math.max(latestRevision - 1, 0))
    setTo(latestRevision)
  }, [latestRevision])

  const diffQuery = useQuery({
    queryKey: ['diff', org, repo, from, to],
    queryFn: () => api.diff(org, repo, from, to),
    enabled: latestRevision >= 0,
  })

  if (latestRevision === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-card/40 py-14 text-center">
        <GitCompare className="size-8 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">还没有修订可比较。</p>
      </div>
    )
  }

  const numbers = Array.from({ length: latestRevision + 1 }, (_, index) => latestRevision - index)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">比较</span>
        <Select value={String(from)} onValueChange={(value) => setFrom(Number(value))}>
          <SelectTrigger className="h-8 w-[100px] text-xs" aria-label="起始修订">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {numbers.map((number) => (
              <SelectItem key={number} value={String(number)}>
                {number === 0 ? '空（r0）' : `r${number}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-muted-foreground">→</span>
        <Select value={String(to)} onValueChange={(value) => setTo(Number(value))}>
          <SelectTrigger className="h-8 w-[100px] text-xs" aria-label="目标修订">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {numbers.map((number) => (
              <SelectItem key={number} value={String(number)}>
                {number === 0 ? '空（r0）' : `r${number}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card className="overflow-hidden py-0">
        {diffQuery.isLoading ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-full" />
          </div>
        ) : diffQuery.isError ? (
          <p className="p-4 text-sm text-destructive">{(diffQuery.error as Error).message}</p>
        ) : diffQuery.data && diffQuery.data.entries.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">两个修订没有差异。</p>
        ) : (
          <div className="flex flex-col divide-y">
            {diffQuery.data?.entries.map((entry) => (
              <div key={entry.path} className="flex items-center gap-3 px-4 py-2.5">
                <Badge variant="outline" className={ACTION_META[entry.action].className}>
                  {ACTION_META[entry.action].letter}
                </Badge>
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{entry.path}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {entry.before ? formatBytes(entry.before.size) : '—'} →{' '}
                  {entry.after ? formatBytes(entry.after.size) : '—'}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
