import { Hono, type Context } from 'hono'
import { and, eq } from 'drizzle-orm'
import { detectBlockbench, draftSchema, type DraftManifest } from '@allin-assets/protocol'
import { getAuthUser } from '../auth-context'
import { apiError } from '../http-error'
import type { AppDb } from '../../../infrastructure/db/client'
import type { StorageDriver } from '../../../infrastructure/storage'
import { drafts } from '../../../infrastructure/db/schema'
import { stageUploadStream, cleanupStagedUpload } from '../../../infrastructure/storage/staging'
import { newId } from '../../../infrastructure/ids'
import { getOrgMembership } from '../../../application/org/membership'
import { getRepoBySlug } from '../../../application/repo/repo'
import { hasPermission } from '../../../domain/org/permissions'
import { getOrgObjectUsage, type QuotaOrg } from '../../../application/object/object'

const base = '/:org/repos/:repo/draft'
const conflict = (c: Context) =>
  apiError(c, 409, 'CONFLICT', '另一窗口已更新暂存区。请保留本页副本后重新加载。')
const missing = (c: Context) => apiError(c, 404, 'NOT_FOUND', '找不到暂存内容')
function scope(c: Context, db: AppDb) {
  const user = getAuthUser(c, db)
  if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '请重新登录')
  const member = getOrgMembership(db, user.id, c.req.param('org')!)
  if (!member || !hasPermission(member.role, 'repo.write')) return missing(c)
  const repo = getRepoBySlug(db, member.org.id, c.req.param('repo')!)
  if (!repo) return missing(c)
  const ids = { orgId: member.org.id, repoId: repo.id, userId: user.id }
  const where = and(
    eq(drafts.orgId, ids.orgId),
    eq(drafts.repoId, ids.repoId),
    eq(drafts.userId, ids.userId),
  )
  const row = db.select().from(drafts).where(where).get()
  const manifest = row ? (JSON.parse(row.manifest) as DraftManifest) : null
  return {
    ids,
    org: member.org,
    key: user.id + ':' + repo.id,
    version: row?.version ?? 0,
    manifest,
    size: row?.size ?? 0,
    storageKey: (id: string) => ['private-drafts', ids.orgId, ids.repoId, ids.userId, id].join('/'),
  }
}
function blobs(manifest: DraftManifest | null) {
  const files = new Map<string, number>()
  for (const batch of manifest?.batches ?? [])
    for (const { file } of batch.rows) if (file.blob) files.set(file.blob, file.size)
  return files
}
export function draftRoutes(db: AppDb, storage: StorageDriver) {
  const app = new Hono()
  app.get('/:org/drafts', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '请重新登录')
    const member = getOrgMembership(db, user.id, c.req.param('org'))
    if (!member || !hasPermission(member.role, 'repo.write')) return missing(c)
    const rows = db
      .select()
      .from(drafts)
      .where(and(eq(drafts.orgId, member.org.id), eq(drafts.userId, user.id)))
      .all()
    c.header('Cache-Control', 'private, no-store')
    return c.json({
      items: rows.flatMap((row) => {
        const data = JSON.parse(row.manifest) as DraftManifest
        const items = data.batches.flatMap((b) => b.rows)
        const model = items
          .filter((r) => /\.bbmodel$/i.test(r.path) || r.modelFormat === 'bbmodel')
          .sort((a, b) => b.file.lastModified - a.file.lastModified)[0]
        return items.length
          ? [
              {
                repoId: row.repoId,
                count: items.length,
                updatedAt: row.updatedAt,
                resume: model ? { id: model.id, name: model.file.name } : undefined,
              },
            ]
          : []
      }),
    })
  })
  app.get(base, (c) => {
    const a = scope(c, db)
    if (a instanceof Response) return a
    c.header('Cache-Control', 'private, no-store')
    return c.json({ key: a.key, draft: a.manifest })
  })
  app.get(base + '/files/:id', async (c) => {
    const a = scope(c, db)
    if (a instanceof Response) return a
    const id = c.req.param('id')!
    const size = blobs(a.manifest).get(id)
    if (size === undefined) return missing(c)
    const stream = await storage.get(a.storageKey(id))
    if (!stream) return missing(c)
    return new Response(stream, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(size),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'attachment',
      },
    })
  })
  // JSON 清单在前，后接新增文件，按行序切分。未变文件只能引用当前个人快照的对象。
  app.put(base, async (c) => {
    const a = scope(c, db)
    if (a instanceof Response) return a
    const length = Number(c.req.header('X-Draft-Bytes'))
    const bad = () => apiError(c, 422, 'VALIDATION_FAILED', '暂存清单或文件长度不符')
    if (!c.req.raw.body || !Number.isSafeInteger(length) || length < 2 || length > 16 * 1024 ** 2)
      return bad()
    const staged = await stageUploadStream(c.req.raw.body)
    const added: string[] = []
    const old = blobs(a.manifest)
    let remove = added
    try {
      const body = Bun.file(staged.path)
      const parsed = draftSchema.safeParse(
        await body
          .slice(0, length)
          .json()
          .catch(() => null),
      )
      if (!parsed.success || parsed.data.key !== a.key) return bad()
      const data = parsed.data
      if (a.manifest?.writeId === data.writeId) return c.json({ draft: a.manifest })
      if (a.version !== data.version) return conflict(c)
      const quota = () => apiError(c, 403, 'QUOTA_EXCEEDED', '草稿超出组织存储配额')
      let offset = length,
        size = 0
      const rows = data.batches.flatMap((b) => b.rows)
      const files = rows.map((r) => r.file)
      const known = new Set(
        a.manifest?.batches.flatMap((b) =>
          b.rows.filter((r) => r.modelFormat === 'bbmodel').map((r) => r.file.blob),
        ) ?? [],
      )
      // 旧附件只校验引用，不因管理员收紧配额而阻止删除。新内容必须满足当前限制。
      let largestNew: number | undefined
      for (const file of files) {
        size += file.size
        if (file.blob) {
          if (old.get(file.blob) !== file.size) return bad()
        } else {
          offset += file.size
          largestNew = Math.max(largestNew ?? 0, file.size)
        }
      }
      if (offset !== staged.size || size > 1024 ** 3) return bad()
      const exceedsLimits = (org: QuotaOrg) => {
        if (largestNew === undefined && size <= a.size) return false
        if (
          largestNew !== undefined &&
          org.quotaObjectSize !== null &&
          largestNew > org.quotaObjectSize
        )
          return true
        return (
          org.quotaStorage !== null &&
          getOrgObjectUsage(db, org.id) - a.size + size > org.quotaStorage
        )
      }
      if (exceedsLimits(a.org)) return quota()
      offset = length
      for (const row of rows) {
        const { file } = row
        const model = file.blob
          ? known.has(file.blob)
          : /\.json$/i.test(row.path) &&
            (await detectBlockbench(body.slice(offset, offset + file.size)))
        if (model) row.modelFormat = 'bbmodel'
        else delete row.modelFormat
        if (!file.blob) {
          file.blob = newId()
          added.push(file.blob)
          await storage.put(
            a.storageKey(file.blob),
            body.slice(offset, offset + file.size).stream(),
          )
          offset += file.size
        }
      }
      data.version++
      const result = db.transaction(
        () => {
          const current = scope(c, db)
          if (current instanceof Response) return current
          if (current.key !== a.key || current.version !== a.version) return conflict(c)
          if (exceedsLimits(current.org)) return quota()
          const values = {
            ...a.ids,
            version: data.version,
            size,
            updatedAt: new Date().toISOString(),
            manifest: JSON.stringify(data),
          }
          db.insert(drafts)
            .values(values)
            .onConflictDoUpdate({
              target: [drafts.orgId, drafts.repoId, drafts.userId],
              set: values,
            })
            .run()
          return null
        },
        { behavior: 'immediate' },
      )
      if (result) return result
      const keep = blobs(data)
      remove = [...old.keys()].filter((id) => !keep.has(id))
      return c.json({ draft: data })
    } finally {
      await cleanupStagedUpload(staged)
      for (const id of remove) await storage.delete(a.storageKey(id)).catch(() => {})
    }
  })
  return app
}
