import {
  browserTransport,
  DraftConflict,
  getDraft,
  readDraftFile,
  putDraft,
  type DraftManifest,
} from '@allin-assets/api-client'
import type { StagingState } from './staging'
import { readDraft, clearLegacy } from './staging-db'

export { DraftConflict }
type Channel = {
  path: string
  key: string
  version: number
  blobs: WeakMap<File, string>
  legacy?: number
}
export function channel(scope: string, key: string): Channel {
  const [org, repo] = scope.split('/')
  return {
    path: '/orgs/' + org + '/repos/' + repo + '/draft',
    key,
    version: 0,
    blobs: new WeakMap(),
  }
}
async function hydrate(
  c: Channel,
  draft: DraftManifest,
  cached?: Map<string, File>,
): Promise<StagingState> {
  const rows = draft.batches.flatMap((b) => b.rows)
  const files = new Map<string, File>()
  let index = 0
  async function next() {
    while (index < rows.length) {
      const row = rows[index++]!
      const f = row.file
      if (!f.blob) throw Error('缺少暂存文件标识')
      const known = cached?.get(f.blob)
      if (
        known &&
        known.size === f.size &&
        known.name === f.name &&
        known.lastModified === f.lastModified &&
        known.type === f.type
      ) {
        c.blobs.set(known, f.blob)
        files.set(row.id, known)
        continue
      }
      const data = await readDraftFile(browserTransport, c.path, f)
      const file = new File([data], f.name, { type: f.type, lastModified: f.lastModified })
      c.blobs.set(file, f.blob)
      files.set(row.id, file)
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, rows.length) }, () => next()))
  return {
    activeBatchId: draft.activeBatchId,
    batches: draft.batches.map((b) => ({
      ...b,
      rows: b.rows.map((r) => ({ ...r, file: files.get(r.id)! })),
    })),
  }
}
export async function pull(c: Channel, previous?: { remote: Channel; snapshot?: StagingState }) {
  const { key, draft } = await getDraft(browserTransport, c.path, c.key)
  c.version = draft?.version ?? 0
  const cached = new Map<string, File>()
  if (previous?.remote.key === key)
    for (const batch of previous.snapshot?.batches ?? [])
      for (const row of batch.rows) {
        const id = previous.remote.blobs.get(row.file)
        if (id) cached.set(id, row.file)
      }
  const state: StagingState = draft
    ? await hydrate(c, draft, cached)
    : { batches: [], activeBatchId: null }
  const local = await readDraft(c.key).catch(() => undefined)
  if (local?.state.batches.some((b) => b.rows.length || b.title || b.description)) {
    c.legacy = local.version
    for (const b of local.state.batches) {
      if (!b.rows.length && !b.title && !b.description) continue
      // 不覆盖另一个入口上传的个人修改列表。
      const batch = {
        ...b,
        id: crypto.randomUUID(),
        name: '旧版导入 · ' + b.name,
        rows: b.rows.map((r) => ({ ...r, id: crypto.randomUUID() })),
      }
      state.batches.push(batch)
      if (!state.activeBatchId || b.id === local.state.activeBatchId) state.activeBatchId = batch.id
    }
    await push(c, state, crypto.randomUUID())
  }
  return state
}
export async function push(c: Channel, state: StagingState, writeId: string) {
  const parts: File[] = []
  const manifest: DraftManifest = {
    key: c.key,
    version: c.version,
    writeId,
    activeBatchId: state.activeBatchId,
    batches: state.batches.map((b) => ({
      ...b,
      rows: b.rows.map(({ file, ...r }) => {
        const blob = c.blobs.get(file)
        if (!blob) parts.push(file)
        const { name, type, lastModified, size } = file
        return { ...r, file: { name, type, lastModified, size, blob } }
      }),
    })),
  }
  const draft = await putDraft(browserTransport, c.path, manifest, parts)
  c.version = draft.version
  const next = new WeakMap<File, string>()
  draft.batches.forEach((batch, i) =>
    batch.rows.forEach((row, j) => {
      if (row.file.blob) next.set(state.batches[i]!.rows[j]!.file, row.file.blob)
    }),
  )
  c.blobs = next
  if (c.legacy !== undefined) {
    await clearLegacy(c.key, c.legacy).catch(() => {})
    c.legacy = undefined
  }
}
