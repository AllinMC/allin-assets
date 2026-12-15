import { Hono } from 'hono'
import { createRepoRequestSchema, treeQuerySchema } from '@allin-assets/protocol'
import { hasPermission } from '../../../domain/org/permissions'
import { getOrgMembership } from '../../../application/org/membership'
import {
  createRepo,
  getRepoBySlug,
  listRepoInfos,
  toRepoInfo,
} from '../../../application/repo/repo'
import { getRepoTree } from '../../../application/repo/tree'
import type { AppDb } from '../../../infrastructure/db/client'
import { getAuthUser } from '../auth-context'
import { apiError } from '../http-error'

/** 资产仓库路由（挂载在 /api/v1/orgs） */
export function repoRoutes(db: AppDb) {
  const app = new Hono()

  // 仓库列表
  app.get('/:org/repos', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    return c.json({ items: listRepoInfos(db, membership.org.id) })
  })

  // 创建仓库（需要 repo.create）
  app.post('/:org/repos', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.create'))
      return apiError(c, 403, 'FORBIDDEN', '无权创建仓库')

    const parsed = createRepoRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const repo = createRepo(db, { orgId: membership.org.id, ...parsed.data })
    if (!repo) return apiError(c, 409, 'CONFLICT', '仓库 slug 已被占用')
    return c.json({ repo }, 201)
  })

  // 仓库详情（含最新修订号）
  app.get('/:org/repos/:repo', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')
    return c.json({ repo: toRepoInfo(repo) })
  })

  // 某修订的路径树（rev 缺省 = 最新修订）
  app.get('/:org/repos/:repo/tree', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const parsed = treeQuerySchema.safeParse({
      rev: c.req.query('rev') || undefined,
      path: c.req.query('path') ?? undefined,
    })
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '查询参数校验失败')

    const tree = getRepoTree(db, repo, parsed.data)
    if (!tree) return apiError(c, 404, 'NOT_FOUND', '修订不存在')
    return c.json(tree)
  })

  return app
}
