import { Hono } from 'hono'
import { diffQuerySchema, logQuerySchema } from '@allin-assets/protocol'
import { hasPermission } from '../../../domain/org/permissions'
import { getOrgMembership } from '../../../application/org/membership'
import { diffRevisions } from '../../../application/repo/diff'
import { getRepoBySlug } from '../../../application/repo/repo'
import { getRevisionByNumber, listRevisions } from '../../../application/repo/revision'
import type { AppDb } from '../../../infrastructure/db/client'
import { getAuthUser } from '../auth-context'
import { apiError } from '../http-error'

/** 修订历史与差异路由（挂载在 /api/v1/orgs） */
export function revisionRoutes(db: AppDb) {
  const app = new Hono()

  // 修订历史（按修订号倒序）
  app.get('/:org/repos/:repo/commits', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const parsed = logQuerySchema.safeParse({ limit: c.req.query('limit') || undefined })
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '查询参数校验失败')

    return c.json({ items: listRevisions(db, repo.id, parsed.data.limit) })
  })

  // 单个修订
  app.get('/:org/repos/:repo/commits/:rev', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const rev = Number(c.req.param('rev'))
    if (!Number.isInteger(rev) || rev <= 0)
      return apiError(c, 422, 'VALIDATION_FAILED', '修订号不合法')

    const revision = getRevisionByNumber(db, repo.id, rev)
    if (!revision) return apiError(c, 404, 'NOT_FOUND', '修订不存在')
    return c.json({ revision })
  })

  // 两个修订间的差异（from / to 缺省取相邻修订）
  app.get('/:org/repos/:repo/diff', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const parsed = diffQuerySchema.safeParse({
      from: c.req.query('from') || undefined,
      to: c.req.query('to') || undefined,
    })
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '查询参数校验失败')

    const latest = repo.nextRevision - 1
    const to = parsed.data.to ?? latest
    const from = parsed.data.from ?? Math.max(to - 1, 0)

    const diff = diffRevisions(db, repo, from, to)
    if (!diff) return apiError(c, 404, 'NOT_FOUND', '修订不存在')
    return c.json(diff)
  })

  return app
}
