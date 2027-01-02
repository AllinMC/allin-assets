import {
  ApiError,
  DraftConflict,
  type DraftManifest,
  type TreeEntry,
} from '@allin-assets/api-client'

type Batch = DraftManifest['batches'][number]
type Row = Batch['rows'][number]
export interface Choice {
  path: string
  batchId?: string
  batchName?: string
  row?: Row
  entry?: TreeEntry
}
export interface Target {
  batchId: string
  row: Row
}
export type State = 'waiting' | 'saving' | 'synced' | 'failed' | 'conflict'
type Update = (state: State, reason?: string) => void

const eligible = (r: { path: string; modelFormat?: string }) =>
  /\.bbmodel$/i.test(r.path) || (/\.json$/i.test(r.path) && r.modelFormat === 'bbmodel')
export function choices(
  tree: TreeEntry[],
  draft: DraftManifest | null,
  detected?: WeakSet<object>,
): Choice[] {
  const entries = new Map(tree.map((e) => [e.path, e]))
  const result: Choice[] = []
  const staged = new Set<string>()
  for (const batch of draft?.batches ?? []) {
    for (const row of batch.rows) {
      staged.add(row.path)
      if (eligible(row) || detected?.has(row))
        result.push({
          path: row.path,
          batchId: batch.id,
          batchName: batch.name,
          row,
          entry: entries.get(row.path),
        })
    }
  }
  for (const entry of tree)
    if (!staged.has(entry.path) && (eligible(entry) || detected?.has(entry)))
      result.push({ path: entry.path, entry })
  return result
}

export function bindTarget(choice: Choice, draft: DraftManifest | null, batch?: string): Target {
  const batchId =
    choice.batchId ?? batch ?? draft?.activeBatchId ?? draft?.batches[0]?.id ?? crypto.randomUUID()
  const row: Row = choice.row ?? {
    id: crypto.randomUUID(),
    path: choice.path,
    source: 'file',
    modelFormat: 'bbmodel',
    editBase: { path: choice.path, sha256: choice.entry?.sha256 ?? null },
    file: {
      name: choice.path.split('/').pop()!,
      size: 0,
      lastModified: 0,
      type: 'application/json',
    },
  }
  return { batchId, row }
}

export function patch(
  key: string,
  base: DraftManifest | null,
  target: Target,
  blob: Blob,
): DraftManifest {
  const { row, batchId } = target
  const batches = base?.batches.slice() ?? []
  if (!batches.length)
    batches.push({ id: batchId, name: 'Blockbench', createdAt: Date.now(), rows: [] })
  const index = batches.findIndex((b) => b.id === batchId)
  const batch = batches[index]
  if (!batch) throw new DraftConflict('修改列表已变化，请重新打开')
  const rows = batch.rows.slice()
  const at = rows.findIndex((r) => r.id === row.id)
  if (rows.some((r) => r.path === row.path && r.id !== row.id))
    throw new DraftConflict('暂存区已存在同路径修改')
  const next: Row = {
    ...row,
    modelFormat: 'bbmodel',
    file: {
      name: row.file.name,
      type: row.file.type || 'application/json',
      size: blob.size,
      lastModified: Date.now(),
    },
  }
  if (at < 0) rows.push(next)
  else rows[at] = next
  batches[index] = { ...batch, rows }
  return {
    key,
    version: base?.version ?? 0,
    writeId: crypto.randomUUID(),
    activeBatchId: base?.activeBatchId ?? batchId,
    batches,
  }
}
type Job = { target: Target; blob: Blob; update: Update }
export class DraftQueue {
  private pending = new Map<string, Job>()
  private sending?: { job: Job; manifest: DraftManifest }
  private active?: Promise<void>
  private timer?: ReturnType<typeof setTimeout>
  private stopped = false
  problem?: Error
  constructor(
    readonly key: string,
    public draft: DraftManifest | null,
    private send: (manifest: DraftManifest, file: Blob) => Promise<DraftManifest>,
  ) {}

  change(target: Target, blob: Blob, update: Update) {
    if (this.stopped) return
    this.pending.set(target.row.id, { target, blob, update })
    if (this.problem) {
      this.report()
      return
    }
    update('waiting')
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), 850)
  }
  flush(): Promise<void> {
    clearTimeout(this.timer)
    if (!this.active)
      this.active = this.drain().finally(() => {
        this.active = undefined
      })
    return this.active
  }
  async retry() {
    if (this.stopped || this.problem instanceof DraftConflict) return
    this.problem = undefined
    await this.flush()
  }
  stop() {
    this.stopped = true
    clearTimeout(this.timer)
    this.pending.clear()
    this.sending = undefined
  }

  private report() {
    const conflict = this.problem instanceof DraftConflict
    const why = conflict
      ? '其他客户端已更新，请先另存副本，再重新打开'
      : this.problem instanceof ApiError
        ? (
            {
              401: '登录已失效，请先保存本地副本再重新登录',
              403: '没有写入权限或配额不足',
              404: '仓库或写入权限已变化',
              422: '暂存数据无效或超限',
            } as Record<number, string>
          )[this.problem.status]
        : undefined
    const notify = (job: Job) =>
      job.update(conflict ? 'conflict' : 'failed', why ?? '未同步，请检查连接后重试')
    if (this.sending) notify(this.sending.job)
    this.pending.forEach(notify)
  }
  private async drain() {
    while (!this.stopped && !this.problem) {
      try {
        if (!this.sending) {
          const job = this.pending.values().next().value
          if (!job) return
          const manifest = patch(this.key, this.draft, job.target, job.blob)
          this.pending.delete(job.target.row.id)
          this.sending = { job, manifest }
        }
        const { job, manifest } = this.sending
        job.update('saving')
        // 请求中断后保留原始报文和 writeId，确认回执前不处理后一笔。
        const draft = await this.send(manifest, job.blob)
        if (this.stopped) return
        this.draft = draft
        this.sending = undefined
        if (!this.pending.has(job.target.row.id)) job.update('synced')
      } catch (e) {
        if (this.stopped) return
        this.problem = e instanceof Error ? e : Error('同步失败')
        this.report()
      }
    }
  }
}
