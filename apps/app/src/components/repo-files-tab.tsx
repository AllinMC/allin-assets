import { useQuery } from '@tanstack/react-query'
import {
  Box,
  Download,
  File as FileIcon,
  Image as ImageIcon,
  Music,
  Search,
  Upload,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api, objectUrl, type Revision, type TreeEntry } from '@/lib/api'
import { formatBytes, mimeForPath, previewKind } from '@/lib/format'
import { cn } from '@/lib/utils'
import { BbmodelPreview } from '@/components/bbmodel-preview'
import { NewSubmissionDialog } from '@/components/new-submission-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

function EntryIcon({ path }: { path: string }) {
  const kind = previewKind(path)
  const Icon =
    kind === 'image' ? ImageIcon : kind === 'audio' ? Music : kind === 'model' ? Box : FileIcon
  return <Icon className="size-4 shrink-0 text-muted-foreground" />
}

function useBlobUrl(url: string, mime: string | null): string | null {
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!mime) return
    let cancelled = false
    let created: string | null = null
    setBlobUrl(null)
    void (async () => {
      try {
        const res = await fetch(url, { credentials: 'include' })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const blob = new Blob([await res.arrayBuffer()], { type: mime })
        created = URL.createObjectURL(blob)
        if (!cancelled) setBlobUrl(created)
      } catch {
        // 加载失败则保持占位
      }
    })()
    return () => {
      cancelled = true
      if (created) URL.revokeObjectURL(created)
    }
  }, [url, mime])
  return blobUrl
}

function PreviewEntry({ org, repo, entry }: { org: string; repo: string; entry: TreeEntry }) {
  const kind = previewKind(entry.path)
  const href = objectUrl(org, repo, entry.sha256)
  const mime = kind === 'image' || kind === 'audio' ? mimeForPath(entry.path) : null
  const blobUrl = useBlobUrl(href, mime)
  return (
    <div className="flex w-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b p-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="truncate font-mono text-sm">{entry.path}</div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <span>{formatBytes(entry.size)}</span>
            <span>·</span>
            <span className="font-mono">sha256 {entry.sha256.slice(0, 12)}…</span>
          </div>
        </div>
        <Button asChild variant="outline" size="sm">
          <a href={href} download={entry.path.split('/').pop()}>
            <Download />
            下载
          </a>
        </Button>
      </div>
      <div className="flex min-h-[280px] w-full items-center justify-center p-4">
        {kind === 'image' &&
          (blobUrl ? (
            <img
              src={blobUrl}
              alt={entry.path}
              className="max-h-[440px] w-full rounded-lg object-contain"
            />
          ) : (
            <Skeleton className="h-[280px] w-full rounded-lg" />
          ))}
        {kind === 'audio' && (
          <div className="flex w-full flex-col items-center gap-4 py-6">
            <div className="flex size-20 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/30 to-fuchsia-500/20">
              <Music className="size-8 text-violet-300" />
            </div>
            {blobUrl ? (
              <audio controls src={blobUrl} className="w-full" preload="metadata" />
            ) : (
              <Skeleton className="h-10 w-full" />
            )}
          </div>
        )}
        {kind === 'model' && <BbmodelPreview url={href} />}
        {kind === 'other' && (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-xs text-muted-foreground">
            <FileIcon className="size-8" />
            该类型暂不支持预览，可下载后查看
          </div>
        )}
      </div>
    </div>
  )
}

/** 仓库 · 文件浏览 tab：路径树 + 预览 + 上传提交入口 */
export function RepoFilesTab({
  org,
  repo,
  latestRevision,
  revisions,
  canWrite,
  onSubmitted,
  initialRev,
}: {
  org: string
  repo: string
  latestRevision: number
  revisions: Revision[]
  canWrite: boolean
  onSubmitted: () => void
  initialRev?: number
}) {
  const [rev, setRev] = useState<number | undefined>(initialRev)
  const [filter, setFilter] = useState('')
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)

  const viewRev = rev ?? latestRevision
  const latestTree = useQuery({
    queryKey: ['tree', org, repo, latestRevision],
    queryFn: () => api.tree(org, repo, latestRevision > 0 ? latestRevision : undefined),
    enabled: latestRevision > 0,
  })
  const oldTree = useQuery({
    queryKey: ['tree', org, repo, viewRev],
    queryFn: () => api.tree(org, repo, viewRev),
    enabled: viewRev > 0 && viewRev !== latestRevision,
  })

  const entries =
    viewRev === 0
      ? []
      : viewRev === latestRevision
        ? (latestTree.data?.entries ?? [])
        : (oldTree.data?.entries ?? [])
  const loading =
    viewRev > 0 && (viewRev === latestRevision ? latestTree.isLoading : oldTree.isLoading)

  const filtered = useMemo(() => {
    const keyword = filter.trim().toLowerCase()
    if (!keyword) return entries
    return entries.filter((entry) => entry.path.toLowerCase().includes(keyword))
  }, [entries, filter])

  const selected = useMemo(
    () => entries.find((entry) => entry.path === selectedPath) ?? entries[0] ?? null,
    [entries, selectedPath],
  )
  const existingPaths = useMemo(
    () => new Set((latestTree.data?.entries ?? []).map((entry) => entry.path)),
    [latestTree.data],
  )

  const revisionNumbers = useMemo(() => {
    const numbers = new Set(revisions.map((item) => item.number))
    if (latestRevision > 0) numbers.add(latestRevision)
    return [...numbers].sort((a, b) => b - a)
  }, [revisions, latestRevision])

  if (latestRevision === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed bg-card/40 px-6 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-xl border bg-muted/40">
          <Upload className="size-5 text-violet-400" />
        </span>
        <div className="text-sm font-medium">仓库还没有修订</div>
        <p className="max-w-sm text-xs text-muted-foreground">
          上传文件并提交第一张审批单；评审通过并合并后，会生成 r1 并在这里浏览。
        </p>
        {canWrite && (
          <NewSubmissionDialog
            open={uploadOpen}
            onOpenChange={setUploadOpen}
            org={org}
            repo={repo}
            latestRevision={latestRevision}
            existingPaths={existingPaths}
            onCreated={onSubmitted}
          />
        )}
        {canWrite && (
          <Button className="mt-1" onClick={() => setUploadOpen(true)}>
            <Upload />
            上传并提交
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="搜索路径…"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <Select value={String(viewRev)} onValueChange={(value) => setRev(Number(value))}>
          <SelectTrigger className="h-8 w-[100px] text-xs" aria-label="选择修订">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {revisionNumbers.map((number) => (
              <SelectItem key={number} value={String(number)}>
                r{number}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canWrite && (
          <>
            <NewSubmissionDialog
              open={uploadOpen}
              onOpenChange={setUploadOpen}
              org={org}
              repo={repo}
              latestRevision={latestRevision}
              existingPaths={existingPaths}
              onCreated={onSubmitted}
            />
            <Button size="sm" className="h-8" onClick={() => setUploadOpen(true)}>
              <Upload />
              上传并提交
            </Button>
          </>
        )}
      </div>

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <Skeleton className="h-[420px] rounded-xl" />
          <Skeleton className="h-[420px] rounded-xl" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <Card className="flex flex-col overflow-hidden py-0">
            <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5 text-xs text-muted-foreground">
              <span>
                r{viewRev} · {entries.length} 个文件
              </span>
              {filter && <span>匹配 {filtered.length} 个</span>}
            </div>
            <ScrollArea className="h-[520px]">
              <div className="flex flex-col gap-0.5 p-2">
                {filtered.length === 0 && (
                  <div className="py-10 text-center text-xs text-muted-foreground">
                    没有匹配的文件
                  </div>
                )}
                {filtered.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => setSelectedPath(entry.path)}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/60',
                      selected?.path === entry.path && 'bg-muted',
                    )}
                  >
                    <EntryIcon path={entry.path} />
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">{entry.path}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatBytes(entry.size)}
                    </span>
                  </button>
                ))}
              </div>
            </ScrollArea>
          </Card>

          <Card className="sticky top-4 h-fit overflow-hidden py-0">
            {selected ? (
              <PreviewEntry key={selected.path} org={org} repo={repo} entry={selected} />
            ) : (
              <div className="flex h-[320px] items-center justify-center text-xs text-muted-foreground">
                选择左侧文件查看预览
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
