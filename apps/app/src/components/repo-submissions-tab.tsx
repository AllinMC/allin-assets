import { useQuery } from '@tanstack/react-query'
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table'
import { Inbox, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { api, type Member, type Role, type Submission, type SubmissionStatus } from '@/lib/api'
import { formatTime, STATUS_META } from '@/lib/format'
import { can } from '@/lib/permissions'
import { SubmissionDetailDialog } from '@/components/submission-detail-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, Submission>()
const EMPTY: Submission[] = []

const STATUS_FILTERS: { value: 'all' | SubmissionStatus; label: string }[] = [
  { value: 'all', label: '全部状态' },
  { value: 'in_review', label: '待审批' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已拒绝' },
  { value: 'merged', label: '已合并' },
]

export function RepoSubmissionsTab({
  org,
  repo,
  role,
  members,
  onGoFiles,
}: {
  org: string
  repo: string
  role: Role | undefined
  members: Member[]
  onGoFiles: () => void
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | SubmissionStatus>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const memberNames = useMemo(
    () => new Map(members.map((member) => [member.userId, member.displayName])),
    [members],
  )

  const submissionsQuery = useQuery({
    queryKey: ['submissions', org, repo, statusFilter],
    queryFn: () => api.submissions(org, repo, statusFilter === 'all' ? undefined : statusFilter),
  })
  const data = submissionsQuery.data?.items ?? EMPTY
  const canReview = can(role, 'submission.review')

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('title', { header: '标题' }),
        helper.accessor('status', {
          header: '状态',
          cell: (ctx) => {
            const status = ctx.getValue() as SubmissionStatus
            return (
              <Badge variant="outline" className={STATUS_META[status].className}>
                {STATUS_META[status].label}
              </Badge>
            )
          },
        }),
        helper.accessor('baseRevision', {
          header: '基线',
          cell: (ctx) => <span className="font-mono text-xs">r{ctx.getValue()}</span>,
        }),
        helper.accessor('authorId', {
          header: '作者',
          cell: (ctx) => memberNames.get(ctx.getValue()) ?? ctx.getValue().slice(0, 8),
        }),
        helper.accessor('createdAt', {
          header: '创建时间',
          cell: (ctx) => (
            <span className="text-xs text-muted-foreground">{formatTime(ctx.getValue())}</span>
          ),
        }),
      ]),
    [memberNames],
  )

  const table = useTable({ features, columns, data })

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={statusFilter}
          onValueChange={(value) => setStatusFilter(value as 'all' | SubmissionStatus)}
        >
          <SelectTrigger className="h-8 w-[130px] text-xs" aria-label="按状态过滤">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_FILTERS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => void submissionsQuery.refetch()}
        >
          <RefreshCw />
          刷新
        </Button>
        <span className="ml-auto text-xs text-muted-foreground">
          共 {data.length} 张审批单 · 点击行查看详情
        </span>
      </div>

      <Card className="overflow-hidden py-0">
        {submissionsQuery.isLoading ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : data.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 text-center">
            <Inbox className="size-8 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">还没有审批单。</p>
            <Button variant="outline" size="sm" onClick={onGoFiles}>
              去文件页上传并提交
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id}>
                  {group.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => setSelectedId(row.original.id)}
                >
                  {row.getAllCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {cell.column.id === 'title' ? (
                        <span className="font-medium">{String(cell.getValue() ?? '')}</span>
                      ) : (
                        <table.FlexRender cell={cell} />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <SubmissionDetailDialog
        open={selectedId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null)
        }}
        org={org}
        repo={repo}
        submissionId={selectedId}
        canReview={canReview}
        memberNames={memberNames}
      />
    </div>
  )
}
