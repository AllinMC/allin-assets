import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { productSpecSchema, releaseVersionSchema, InvalidRelease } from '@allin-assets/protocol'
import { getAuthUser } from '../auth-context'
import { apiError } from '../http-error'
import type { AppDb } from '../../../infrastructure/db/client'
import type { StorageDriver } from '../../../infrastructure/storage'
import { getOrgMembership } from '../../../application/org/membership'
import { hasPermission } from '../../../domain/org/permissions'
import { getObjectRecord } from '../../../application/object/object'
import {
  archive,
  listProducts,
  planProduct,
  saveProduct,
  packageProduct,
} from '../../../application/release/product'
const root = '/:org/products'
const save = z.object({ spec: productSpecSchema, revision: z.number().int().nonnegative() })
const publish = z.object({ version: releaseVersionSchema, revision: z.number().int().positive() })
const missing = (c: Context) => apiError(c, 404, 'NOT_FOUND', '未找到资源包')
function access(db: AppDb, c: Context, write = false) {
  const user = getAuthUser(c, db)
  if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '请先登录')
  const org = c.req.param('org')!
  const member = getOrgMembership(db, user.id, org)
  if (!member) return missing(c)
  if (!hasPermission(member.role, write ? 'submission.review' : 'repo.read'))
    return apiError(c, 403, 'FORBIDDEN', '需要评审或管理权限')
  c.header('Cache-Control', 'private, no-store')
  return { org, orgId: member.org.id, actor: user.id }
}
export function productRoutes(db: AppDb, storage: StorageDriver) {
  const app = new Hono()
  app.get(root, (c) => {
    const a = access(db, c)
    return a instanceof Response ? a : c.json({ items: listProducts(db, a.orgId) })
  })
  app.post(root + '/preview', async (c) => {
    const input = productSpecSchema.safeParse(await c.req.json().catch(() => null))
    const a = access(db, c)
    if (a instanceof Response) return a
    if (!input.success)
      return apiError(c, 422, 'VALIDATION_FAILED', '请检查名称、英文标识、修订及目录规则')
    try {
      return c.json(planProduct(db, a.orgId, input.data).preview)
    } catch (e) {
      if (e instanceof InvalidRelease) return apiError(c, 422, 'VALIDATION_FAILED', e.message)
      throw e
    }
  })
  app.put(root, async (c) => {
    const input = save.safeParse(await c.req.json().catch(() => null))
    const a = access(db, c, true)
    if (a instanceof Response) return a
    if (!input.success)
      return apiError(c, 422, 'VALIDATION_FAILED', '请检查成品名称、英文标识和目录规则')
    try {
      if (!saveProduct(db, a.orgId, a.actor, input.data.spec, input.data.revision))
        return apiError(c, 409, 'CONFLICT', '此标识已存在或方案已更新，请刷新后核对')
      return c.json({ revision: input.data.revision + 1 })
    } catch (e) {
      if (e instanceof InvalidRelease) return apiError(c, 422, 'VALIDATION_FAILED', e.message)
      throw e
    }
  })
  app.post(root + '/:slug/versions', async (c) => {
    const input = publish.safeParse(await c.req.json().catch(() => null))
    const a = access(db, c, true)
    if (a instanceof Response) return a
    if (!input.success) return apiError(c, 422, 'VALIDATION_FAILED', '请输入三段式版本号')
    try {
      const result = await packageProduct(
        db,
        storage,
        a.org,
        a.orgId,
        a.actor,
        c.req.param('slug')!,
        input.data.revision,
        input.data.version,
      )
      if (result === 'conflict')
        return apiError(c, 409, 'CONFLICT', '版本已归档或编排已变更，请核对后重试')
      if (result === 'forbidden') return apiError(c, 403, 'FORBIDDEN', '权限已变更')
      if (result === 'quota') return apiError(c, 403, 'QUOTA_EXCEEDED', '归档超过存储配额')
      return c.json({ ok: true }, 201)
    } catch (e) {
      if (e instanceof InvalidRelease) return apiError(c, 422, 'VALIDATION_FAILED', e.message)
      throw e
    }
  })
  app.get(root + '/:slug/versions/:version/download', async (c) => {
    const a = access(db, c)
    if (a instanceof Response) return a
    const row = archive(db, a.orgId, c.req.param('slug')!, c.req.param('version')!)
    if (!row) return missing(c)
    const file = getObjectRecord(db, a.orgId, row.sha256)
    if (!file || file.size !== row.size) return missing(c)
    const stream = await storage.get(file.storage)
    if (!stream) return missing(c)
    return new Response(stream, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="' + row.slug + '-' + row.version + '.zip"',
        'Content-Length': String(row.size),
        'Cache-Control': 'private, no-store',
        ETag: '"' + row.sha256 + '"',
      },
    })
  })
  return app
}
