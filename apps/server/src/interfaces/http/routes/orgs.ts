import { Hono } from 'hono'
import { and, eq } from 'drizzle-orm'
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
import { recordAudit } from '../../../application/audit/audit'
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

  // 添加成员（需要 member.manage 权限点）
  app.post('/:org/members', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'member.manage')) {
      return apiError(c, 403, 'FORBIDDEN', '无权管理组织成员')
    }

    const parsed = addOrgMemberRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const { email, userId, role } = parsed.data
    const target = userId
      ? db.select().from(users).where(eq(users.id, userId)).get()
      : email
        ? db.select().from(users).where(eq(users.email, email)).get()
        : undefined
    if (!target) return apiError(c, 404, 'NOT_FOUND', '用户不存在')

    const exists = db
      .select()
      .from(orgMembers)
      .where(and(eq(orgMembers.orgId, membership.org.id), eq(orgMembers.userId, target.id)))
      .get()
    if (exists) return apiError(c, 409, 'CONFLICT', '该用户已是组织成员')

    db.insert(orgMembers).values({ orgId: membership.org.id, userId: target.id, role }).run()
    recordAudit(db, {
      orgId: membership.org.id,
      actor: user.id,
      action: 'member.add',
      target: target.id,
    })
    return c.json({ userId: target.id, role }, 201)
  })

  // 修改成员角色
  app.patch('/:org/members/:userId', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'member.manage')) {
      return apiError(c, 403, 'FORBIDDEN', '无权管理组织成员')
    }

    const parsed = patchOrgMemberRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const targetId = c.req.param('userId')
    const target = db
      .select()
      .from(orgMembers)
      .where(and(eq(orgMembers.orgId, membership.org.id), eq(orgMembers.userId, targetId)))
      .get()
    if (!target) return apiError(c, 404, 'NOT_FOUND', '成员不存在')

    db.update(orgMembers)
      .set({ role: parsed.data.role })
      .where(and(eq(orgMembers.orgId, membership.org.id), eq(orgMembers.userId, targetId)))
      .run()

    recordAudit(db, {
      orgId: membership.org.id,
      actor: user.id,
      action: 'member.role',
      target: targetId,
    })
    return c.json({ userId: targetId, role: parsed.data.role })
  })

  // 移除成员
  app.delete('/:org/members/:userId', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'member.manage')) {
      return apiError(c, 403, 'FORBIDDEN', '无权管理组织成员')
    }

    const targetId = c.req.param('userId')
    const target = db
      .select()
      .from(orgMembers)
      .where(and(eq(orgMembers.orgId, membership.org.id), eq(orgMembers.userId, targetId)))
      .get()
    if (!target) return apiError(c, 404, 'NOT_FOUND', '成员不存在')

    db.delete(orgMembers)
      .where(and(eq(orgMembers.orgId, membership.org.id), eq(orgMembers.userId, targetId)))
      .run()

    recordAudit(db, {
      orgId: membership.org.id,
      actor: user.id,
      action: 'member.remove',
      target: targetId,
    })
    return c.json({ ok: true })
  })

  return app
}
