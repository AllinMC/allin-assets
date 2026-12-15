import { Hono } from 'hono'
import { objectBatchRequestSchema, sha256Schema } from '@allin-assets/protocol'
import { exceedsObjectSizeQuota, exceedsStorageQuota } from '../../../domain/org/quota'
import { hasPermission } from '../../../domain/org/permissions'
import { getOrgMembership } from '../../../application/org/membership'
import { getObjectRecord, getOrgObjectUsage } from '../../../application/object/object'
import { uploadObject } from '../../../application/object/upload'
import { getRepoBySlug } from '../../../application/repo/repo'
import type { AppDb } from '../../../infrastructure/db/client'
import type { ByteRange, StorageDriver } from '../../../infrastructure/storage/driver'
import { getAuthUser } from '../auth-context'
import { apiError } from '../http-error'
import { parseByteRange } from '../range'

function objectHref(orgSlug: string, repoSlug: string, sha256: string): string {
  return `/api/v1/orgs/${orgSlug}/repos/${repoSlug}/objects/${sha256}`
}

/** 对象传输路由（挂载在 /api/v1/orgs） */
export function objectRoutes(db: AppDb, storage: StorageDriver) {
  const app = new Hono()

  // 批量协商传输地址（对齐 LFS batch 语义）
  app.post('/:org/repos/:repo/objects/batch', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const parsed = objectBatchRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')
    const { operation, objects: refs } = parsed.data

    if (operation === 'upload') {
      if (!hasPermission(membership.role, 'repo.write'))
        return apiError(c, 403, 'FORBIDDEN', '无权上传对象')

      // 去重：组织内已有对象无需再传；新对象做配额预检
      const unique = new Map<string, number>()
      for (const ref of refs) if (!unique.has(ref.sha256)) unique.set(ref.sha256, ref.size)
      const existing = new Set<string>()
      let incomingTotal = 0
      for (const [sha256, size] of unique) {
        if (getObjectRecord(db, membership.org.id, sha256)) {
          existing.add(sha256)
          continue
        }
        if (exceedsObjectSizeQuota(size, membership.org.quotaObjectSize)) {
          return apiError(c, 403, 'QUOTA_EXCEEDED', '对象大小超过组织配额')
        }
        incomingTotal += size
      }
      if (
        exceedsStorageQuota(
          getOrgObjectUsage(db, membership.org.id),
          incomingTotal,
          membership.org.quotaStorage,
        )
      ) {
        return apiError(c, 403, 'QUOTA_EXCEEDED', '容量空间超过组织配额')
      }

      return c.json({
        objects: refs.map((ref) => ({
          sha256: ref.sha256,
          size: ref.size,
          actions: existing.has(ref.sha256)
            ? {}
            : { upload: { href: objectHref(membership.org.slug, repo.slug, ref.sha256) } },
        })),
      })
    }

    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权下载对象')

    return c.json({
      objects: refs.map((ref) => {
        const row = getObjectRecord(db, membership.org.id, ref.sha256)
        if (!row) {
          return {
            sha256: ref.sha256,
            size: ref.size,
            actions: {},
            error: { code: 'NOT_FOUND', message: '对象不存在' },
          }
        }
        return {
          sha256: row.sha256,
          size: row.size,
          actions: { download: { href: objectHref(membership.org.slug, repo.slug, row.sha256) } },
        }
      }),
    })
  })

  // 上传对象：流式写入 + sha256 校验 + 去重 + 配额
  app.put('/:org/repos/:repo/objects/:sha256', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')
    if (!hasPermission(membership.role, 'repo.write'))
      return apiError(c, 403, 'FORBIDDEN', '无权上传对象')

    const sha = sha256Schema.safeParse(c.req.param('sha256'))
    if (!sha.success) return apiError(c, 422, 'VALIDATION_FAILED', 'sha256 格式不合法')

    // 已有对象：直接去重成功（不读请求体）
    const existing = getObjectRecord(db, membership.org.id, sha.data)
    if (existing) return c.json({ object: { sha256: existing.sha256, size: existing.size } })

    const stream = c.req.raw.body
    if (!stream) return apiError(c, 422, 'VALIDATION_FAILED', '缺少请求体')

    const result = await uploadObject(db, storage, membership.org, { sha256: sha.data, stream })
    switch (result.status) {
      case 'stored':
      case 'dedup':
        return c.json({ object: { sha256: result.sha256, size: result.size } })
      case 'sha-mismatch':
        return apiError(c, 422, 'VALIDATION_FAILED', 'sha256 与内容不匹配')
      case 'quota-object':
      case 'quota-storage':
        return apiError(c, 403, 'QUOTA_EXCEEDED', '超过组织配额')
    }
  })

  // 下载对象（支持单段 Range）
  app.get('/:org/repos/:repo/objects/:sha256', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权下载对象')

    const sha = sha256Schema.safeParse(c.req.param('sha256'))
    if (!sha.success) return apiError(c, 422, 'VALIDATION_FAILED', 'sha256 格式不合法')

    const row = getObjectRecord(db, membership.org.id, sha.data)
    if (!row) return apiError(c, 404, 'NOT_FOUND', '对象不存在')

    let range: ByteRange | undefined
    const rangeHeader = c.req.header('range')
    if (rangeHeader !== undefined) {
      const parsedRange = parseByteRange(rangeHeader, row.size)
      if (parsedRange === 'invalid') {
        return c.json({ error: { code: 'RANGE_NOT_SATISFIABLE', message: '范围不满足' } }, 416, {
          'content-range': `bytes */${row.size}`,
        })
      }
      range = parsedRange
    }

    const stream = await storage.get(row.storage, range)
    if (!stream) return apiError(c, 404, 'NOT_FOUND', '对象数据不存在')

    const headers: Record<string, string> = {
      'content-type': 'application/octet-stream',
      'accept-ranges': 'bytes',
      'content-length': String(range ? range.end - range.start + 1 : row.size),
      etag: `"${row.sha256}"`,
    }
    if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${row.size}`

    return new Response(stream, { status: range ? 206 : 200, headers })
  })

  return app
}
