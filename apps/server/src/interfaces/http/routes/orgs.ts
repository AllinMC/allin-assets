import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import {
  addOrgMemberRequestSchema,
  createOrgRequestSchema,
  patchOrgMemberRequestSchema,
} from '@allin-assets/protocol'
import type { AppDb } from '../../../infrastructure/db/client'
import { orgMembers, orgs, users } from '../../../infrastructure/db/schema'
import { apiError } from '../http-error'
import { newId } from '../../../infrastructure/ids'
import { hasPermission } from '../../../domain/org/permissions'
import { changeMember, resolveMember, OperationError } from '../../../application/org/member-change'
import type { Context } from 'hono'
import { getAuthUser } from '../auth-context'
import { getOrgMembership } from '../../../application/org/membership'
import { getOrgObjectStats } from '../../../application/object/object'
import { getPlatformSettings } from '../../../application/settings/settings'

/** 组织（租户）路由（挂载在 /api/v1/orgs） */
export function orgRoutes(db: AppDb) {
  const app = new Hono()

  // 我所属的组织
  app.get('/', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const items = db
      .select({
        id: orgs.id,
        slug: orgs.slug,
        name: orgs.name,
        quotaObjectSize: orgs.quotaObjectSize,
        quotaStorage: orgs.quotaStorage,
        role: orgMembers.role,
      })
      .from(orgMembers)
      .innerJoin(orgs, eq(orgMembers.orgId, orgs.id))
      .where(eq(orgMembers.userId, user.id))
      .all()

    return c.json({ items })
  })

  // 创建组织：创建者为 owner；配额从默认组织配额抄入
  app.post('/', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const parsed = createOrgRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const { slug, name } = parsed.data
    const existing = db.select().from(orgs).where(eq(orgs.slug, slug)).get()
    if (existing) return apiError(c, 409, 'CONFLICT', '该组织 slug 已被占用')

    const defaults = getPlatformSettings(db)
    const id = newId()
    db.insert(orgs)
      .values({
        id,
        slug,
        name,
        quotaObjectSize: defaults.defaultQuotaObjectSize,
        quotaStorage: defaults.defaultQuotaStorage,
        createdAt: new Date().toISOString(),
      })
      .run()
    db.insert(orgMembers).values({ orgId: id, userId: user.id, role: 'owner' }).run()

    return c.json(
      {
        org: {
          id,
          slug,
          name,
          quotaObjectSize: defaults.defaultQuotaObjectSize,
          quotaStorage: defaults.defaultQuotaStorage,
        },
        role: 'owner',
      },
      201,
    )
  })

  // 组织信息（仅成员可见；非成员一律 404）
  app.get('/:org', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')

    return c.json({
      org: {
        id: membership.org.id,
        slug: membership.org.slug,
        name: membership.org.name,
        quotaObjectSize: membership.org.quotaObjectSize,
        quotaStorage: membership.org.quotaStorage,
      },
      role: membership.role,
      usage: getOrgObjectStats(db, membership.org.id),
    })
  })

  // 成员列表
  app.get('/:org/members', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')

    const items = db
      .select({
        userId: users.id,
        email: users.email,
        displayName: users.displayName,
        role: orgMembers.role,
      })
      .from(orgMembers)
      .innerJoin(users, eq(users.id, orgMembers.userId))
      .where(eq(orgMembers.orgId, membership.org.id))
      .all()

    return c.json({ items })
  })

  const edit = async (c: Context, op: 'add' | 'role' | 'remove') => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')
    const membership = getOrgMembership(db, user.id, c.req.param('org')!)
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'member.manage'))
      return apiError(c, 403, 'FORBIDDEN', '无权管理组织成员')
    const body: unknown = op === 'remove' ? null : await c.req.json().catch(() => null)
    try {
      return db.transaction(
        () => {
          const orgId = membership.org.id
          if (op === 'add') {
            const parsed = addOrgMemberRequestSchema.safeParse(body)
            if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')
            const { email, userId, role } = parsed.data
            const id = resolveMember(db, userId, email)
            changeMember(db, orgId, id, { op, role }, user.id)
            return c.json({ userId: id, role }, 201)
          }
          const id = c.req.param('userId')!
          if (op === 'remove') {
            changeMember(db, orgId, id, { op }, user.id)
            return c.json({ ok: true })
          }
          const parsed = patchOrgMemberRequestSchema.safeParse(body)
          if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')
          changeMember(db, orgId, id, { op, role: parsed.data.role }, user.id)
          return c.json({ userId: id, role: parsed.data.role })
        },
        { behavior: 'immediate' },
      )
    } catch (e) {
      if (e instanceof OperationError) return apiError(c, e.status, e.code, e.message)
      throw e
    }
  }
  app.post('/:org/members', (c) => edit(c, 'add'))
  app.patch('/:org/members/:userId', (c) => edit(c, 'role'))
  app.delete('/:org/members/:userId', (c) => edit(c, 'remove'))
  return app
}
