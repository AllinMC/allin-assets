import { Hono, type Context } from 'hono'
import { eq } from 'drizzle-orm'
import {
  adminCreateOrgSchema,
  adminUserSearchSchema,
  adminUpdateOrgSchema,
  adminAddMemberSchema,
  patchOrgMemberRequestSchema,
  patchPlatformSettingsRequestSchema,
  auditFilterSchema,
  ulidSchema,
} from '@allin-assets/protocol'
import type { AppDb } from '../../../infrastructure/db/client'
import { orgs } from '../../../infrastructure/db/schema'
import { apiError } from '../http-error'
import { getAdminUser } from '../admin-context'
import { getPlatformSettings, patchPlatformSettings } from '../../../application/settings/settings'
import {
  adminList,
  createOrganization,
  findOrg,
  findUsers,
  listAudit,
  listMembers,
  orgSummaries,
  rolePermissions,
} from '../../../application/admin/console'
import { changeMember, resolveMember, OperationError } from '../../../application/org/member-change'
import { recordAudit, type AuditInput } from '../../../application/audit/audit'

function parse<T>(
  schema: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } },
  input: unknown,
): T {
  const parsed = schema.safeParse(input)
  if (!parsed.success)
    throw new OperationError(422, 'VALIDATION_FAILED', '请检查输入字段及数值范围')
  return parsed.data
}

function changes(before: object, patch: object) {
  const fields: Record<string, string> = {
    name: '名称',
    quotaObjectSize: '单对象',
    quotaStorage: '总容量',
    defaultQuotaObjectSize: '默认单对象',
    defaultQuotaStorage: '默认总容量',
    registrationEnabled: '公开注册',
  }
  const value = (v: unknown) =>
    v === null ? '不限' : typeof v === 'boolean' ? (v ? '开启' : '关闭') : String(v) + ' B'
  return (
    Object.entries(patch)
      .flatMap(([k, v]) => {
        const previous = before[k as keyof typeof before]
        if (v === previous || !fields[k]) return []
        return [k === 'name' ? '修改名称' : fields[k] + ' ' + value(previous) + ' → ' + value(v)]
      })
      .join('，') || '无变化'
  )
}

export function consoleRoutes(db: AppDb) {
  const app = new Hono()
  app.use('*', async (c, next) => {
    if (!getAdminUser(c, db)) return apiError(c, 401, 'UNAUTHENTICATED', '请重新登录管理端')
    await next()
  })

  // 请求体读取结束后重新验证会话，成功记录与业务写入原子提交。拒绝记录在回滚后写入。
  async function write(
    c: Context,
    action: string,
    run: (body: unknown, event: AuditInput) => object,
  ) {
    const body: unknown = c.req.method === 'DELETE' ? null : await c.req.json().catch(() => null)
    const actor = getAdminUser(c, db)
    if (!actor) return apiError(c, 401, 'UNAUTHENTICATED', '请重新登录管理端')
    const event: AuditInput = { actor: actor.id, action }
    try {
      const result = db.transaction(
        () => {
          const data = run(body, event)
          recordAudit(db, event)
          return data
        },
        { behavior: 'immediate' },
      )
      return c.json(result, c.req.method === 'POST' ? 201 : 200)
    } catch (e) {
      if (!(e instanceof OperationError)) throw e
      recordAudit(db, { ...event, result: 'failure', detail: e.message })
      return apiError(c, e.status, e.code, e.message)
    }
  }
  app.get('/settings', (c) => c.json(getPlatformSettings(db)))
  app.patch('/settings', (c) =>
    write(c, 'admin.settings.update', (body, event) => {
      const patch = parse(patchPlatformSettingsRequestSchema.strict(), body)
      if (!Object.keys(patch).length)
        throw new OperationError(422, 'VALIDATION_FAILED', '未提供配置')
      event.target = 'settings'
      event.detail = changes(getPlatformSettings(db), patch)
      patchPlatformSettings(db, patch)
      return getPlatformSettings(db)
    }),
  )
  // 邮箱只在请求体中传递，避免随查询字符串进入访问日志。
  app.post('/users/search', async (c) => {
    const body = await c.req.json().catch(() => null)
    if (!getAdminUser(c, db)) return apiError(c, 401, 'UNAUTHENTICATED', '请重新登录管理端')
    const parsed = adminUserSearchSchema.safeParse(body)
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '查找条件无效')
    return c.json({ items: findUsers(db, parsed.data.query) })
  })
  app.get('/admin-users', (c) => c.json({ items: adminList(db) }))
  app.get('/audit-logs', (c) => {
    const filter = auditFilterSchema.safeParse(c.req.query())
    if (!filter.success) return apiError(c, 422, 'VALIDATION_FAILED', '请检查筛选条件与时间范围')
    return c.json(listAudit(db, filter.data))
  })
  app.get('/orgs', (c) => c.json({ items: orgSummaries(db) }))
  app.post('/orgs', (c) =>
    write(c, 'admin.org.create', (body, event) => {
      const { slug, name, ownerEmail, ownerId } = parse(adminCreateOrgSchema, body)
      if (['admin', 'api', 'settings', 'login', 'health', 'assets'].includes(slug))
        throw new OperationError(422, 'VALIDATION_FAILED', '该组织标识为系统保留')
      const owner = resolveMember(db, ownerId, ownerEmail)
      const org = createOrganization(db, slug, name, owner)
      event.orgId = org.id
      event.target = owner
      return { org }
    }),
  )
  app.get('/orgs/:org', (c) => {
    const org = orgSummaries(db, c.req.param('org'))[0]
    if (!org) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    return c.json({ org, roles: rolePermissions })
  })
  app.patch('/orgs/:org', (c) =>
    write(c, 'admin.org.update', (body, event) => {
      const org = findOrg(db, c.req.param('org'))
      event.orgId = event.target = org.id
      const patch = parse(adminUpdateOrgSchema, body)
      event.detail = changes(org, patch)
      db.update(orgs).set(patch).where(eq(orgs.id, org.id)).run()
      return { org: orgSummaries(db, org.slug)[0] }
    }),
  )
  app.get('/orgs/:org/members', (c) => {
    const org = db
      .select({ id: orgs.id })
      .from(orgs)
      .where(eq(orgs.slug, c.req.param('org')))
      .get()
    if (!org) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    return c.json({ items: listMembers(db, org.id) })
  })
  const members = (c: Context, op: 'add' | 'role' | 'remove') =>
    write(c, 'admin.member.' + op, (body, event) => {
      const org = findOrg(db, c.req.param('org')!)
      event.orgId = org.id
      if (op === 'add') {
        const { userId, email, role } = parse(adminAddMemberSchema, body)
        const id = resolveMember(db, userId, email)
        event.target = id
        event.detail = changeMember(db, org.id, id, { op, role })
        return { userId: id, role }
      }
      const userId = parse(ulidSchema, c.req.param('userId'))
      event.target = userId
      if (op === 'remove') {
        event.detail = changeMember(db, org.id, userId, { op })
        return { ok: true }
      }
      const { role } = parse(patchOrgMemberRequestSchema.strict(), body)
      event.detail = changeMember(db, org.id, userId, { op, role })
      return { userId, role }
    })
  app.post('/orgs/:org/members', (c) => members(c, 'add'))
  app.patch('/orgs/:org/members/:userId', (c) => members(c, 'role'))
  app.delete('/orgs/:org/members/:userId', (c) => members(c, 'remove'))
  return app
}
