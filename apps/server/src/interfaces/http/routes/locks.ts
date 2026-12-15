import { Hono } from 'hono'
import { createLockRequestSchema } from '@allin-assets/protocol'
import { hasPermission } from '../../../domain/org/permissions'
import { isValidRepoPath } from '../../../domain/repo/path'
import { acquireLock, listActiveLocks, releaseLock } from '../../../application/lock/lock'
import { getOrgMembership } from '../../../application/org/membership'
import { getRepoBySlug } from '../../../application/repo/repo'
import type { AppDb } from '../../../infrastructure/db/client'
import { getAuthUser } from '../auth-context'
import { apiError } from '../http-error'

/** 文件锁路由（挂载在 /api/v1/orgs） */
export function lockRoutes(db: AppDb) {
  const app = new Hono()

  // 当前有效的锁列表
  app.get('/:org/repos/:repo/locks', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    return c.json({ items: listActiveLocks(db, repo.id) })
  })

  // 加锁（独占；自己持有则续期）
  app.post('/:org/repos/:repo/locks', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.write'))
      return apiError(c, 403, 'FORBIDDEN', '无权加锁')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const parsed = createLockRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')
    if (!isValidRepoPath(parsed.data.path)) {
      return apiError(c, 422, 'VALIDATION_FAILED', `非法路径：${parsed.data.path}`)
    }

    const result = acquireLock(
      db,
      { id: repo.id, orgId: membership.org.id },
      user.id,
      parsed.data.path,
    )
    if (result.status === 'conflict') return apiError(c, 409, 'CONFLICT', result.message)
    return c.json({ lock: result.lock }, result.status === 'created' ? 201 : 200)
  })

  // 解锁（持锁人或拥有 lock.force 权限的人）
  app.delete('/:org/repos/:repo/locks/:id', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.write'))
      return apiError(c, 403, 'FORBIDDEN', '无权解锁')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const result = releaseLock(
      db,
      { id: repo.id, orgId: membership.org.id },
      c.req.param('id'),
      user.id,
      hasPermission(membership.role, 'lock.force'),
    )
    if (result.status === 'not-found') return apiError(c, 404, 'NOT_FOUND', '锁不存在')
    if (result.status === 'forbidden') return apiError(c, 403, 'FORBIDDEN', '无权解锁他人的锁')
    return c.json({ ok: true })
  })

  return app
}
