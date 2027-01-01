import { Hono, type Context } from 'hono'
import {
  publishReleaseSchema,
  releaseVersionSchema,
  buildTokenRequestSchema,
  ulidSchema,
} from '@allin-assets/protocol'
import {
  publishRelease,
  listReleases,
  releaseByVersion,
  describeRelease,
} from '../../../application/release/release'
import {
  listBuildTokens,
  issueBuildToken,
  revokeBuildToken,
  buildRepo,
  recordBuildRead,
} from '../../../application/release/build-token'
import { getOrgMembership } from '../../../application/org/membership'
import { getRepoBySlug } from '../../../application/repo/repo'
import { getObjectRecord } from '../../../application/object/object'
import { InvalidRelease } from '../../../domain/release/recipe'
import { hasPermission, type Permission } from '../../../domain/org/permissions'
import type { AppDb } from '../../../infrastructure/db/client'
import type { StorageDriver } from '../../../infrastructure/storage'
import { getAuthUser, bearerToken } from '../auth-context'
import { apiError } from '../http-error'

const root = '/:org/repos/:repo'
const missing = (c: Context) => apiError(c, 404, 'NOT_FOUND', '仓库或版本不存在')

function access(c: Context, db: AppDb, permission: Permission) {
  const user = getAuthUser(c, db)
  if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')
  const org = c.req.param('org')!
  const member = getOrgMembership(db, user.id, org)
  if (!member) return missing(c)
  const repo = getRepoBySlug(db, member.org.id, c.req.param('repo')!)
  if (!repo) return missing(c)
  if (!hasPermission(member.role, permission)) return apiError(c, 403, 'FORBIDDEN', '权限不足')
  return { repo, org, user: user.id }
}

export function releaseRoutes(db: AppDb, storage: StorageDriver) {
  const app = new Hono()
  app.get(root + '/releases', (c) => {
    const a = access(c, db, 'repo.read')
    if (a instanceof Response) return a
    return c.json({ items: listReleases(db, a.repo, a.org) })
  })
  app.post(root + '/releases', async (c) => {
    const input = publishReleaseSchema.safeParse(await c.req.json().catch(() => null))
    const a = access(c, db, 'submission.review')
    if (a instanceof Response) return a
    if (!input.success)
      return apiError(c, 422, 'VALIDATION_FAILED', '请检查修订、正式版本号和打包规则')
    try {
      const result = await publishRelease(db, storage, a.repo, a.org, a.user, input.data)
      if (result === 'missing') return missing(c)
      if (result === 'exists') return apiError(c, 409, 'CONFLICT', '此版本已发行，不能覆盖')
      if (result === 'quota') return apiError(c, 403, 'QUOTA_EXCEEDED', '归档超过组织配额')
      if (result === 'forbidden') return apiError(c, 403, 'FORBIDDEN', '权限不足')
      return c.json({ release: result }, 201)
    } catch (e) {
      if (e instanceof InvalidRelease) return apiError(c, 422, 'VALIDATION_FAILED', e.message)
      throw e
    }
  })
  app.get(root + '/build-tokens', (c) => {
    const a = access(c, db, 'org.settings')
    return a instanceof Response ? a : c.json({ items: listBuildTokens(db, a.repo) })
  })
  app.post(root + '/build-tokens', async (c) => {
    const input = buildTokenRequestSchema.safeParse(await c.req.json().catch(() => null))
    const a = access(c, db, 'org.settings')
    if (a instanceof Response) return a
    if (!input.success)
      return apiError(c, 422, 'VALIDATION_FAILED', '需要令牌名称和 1 至 90 天的有效期')
    c.header('Cache-Control', 'no-store')
    return c.json(issueBuildToken(db, a.repo, a.user, input.data), 201)
  })
  app.delete(root + '/build-tokens/:id', (c) => {
    const a = access(c, db, 'org.settings')
    if (a instanceof Response) return a
    const id = ulidSchema.safeParse(c.req.param('id'))
    if (!id.success || !revokeBuildToken(db, a.repo, a.user, id.data)) return missing(c)
    return c.json({ ok: true })
  })
  // 精确坐标的 Maven ZIP。Gradle 使用 artifact() 元数据和 @zip，不解析 POM。
  app.get(root + '/maven/*', async (c) => {
    const org = c.req.param('org')!
    const token = bearerToken(c)
    const a = token?.startsWith('aar_')
      ? buildRepo(db, org, c.req.param('repo')!, token)
      : access(c, db, 'repo.read')
    if (a instanceof Response) return a
    if (!a) return missing(c)
    const version = releaseVersionSchema.safeParse(c.req.path.split('/').at(-2))
    if (!version.success) return missing(c)
    const row = releaseByVersion(db, a.repo, version.data)
    if (!row) return missing(c)
    const info = describeRelease(row, org, a.repo.slug)
    if (c.req.path !== info.downloadPath) return missing(c)
    const record = getObjectRecord(db, a.repo.orgId, row.sha256)
    if (!record || record.size !== row.size) return missing(c)
    const head = c.req.method === 'HEAD'
    const stream = head ? null : await storage.get(record.storage)
    if (head ? (await storage.stat(record.storage))?.size !== row.size : !stream) return missing(c)
    if (stream && 'tokenId' in a && !recordBuildRead(db, a.repo, a.tokenId, row.version)) {
      await stream.cancel()
      return missing(c)
    }
    return new Response(stream, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Length': String(row.size),
        'Content-Disposition': 'attachment; filename="' + a.repo.slug + '-' + row.version + '.zip"',
        'Cache-Control': 'private, no-store',
        ETag: '"' + row.sha256 + '"',
      },
    })
  })
  return app
}
