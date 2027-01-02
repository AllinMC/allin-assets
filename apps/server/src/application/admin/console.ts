import { and, desc, eq, sql, or, gte, lt } from 'drizzle-orm'
import type {
  AccountSummary,
  AdminOrg,
  AdminMember,
  Role,
  AuditFilter,
  AuditPage,
} from '@allin-assets/protocol'
import { roleSchema } from '@allin-assets/protocol'
import type { AppDb } from '../../infrastructure/db/client'
import {
  adminUsers,
  users,
  orgs,
  orgMembers,
  auditLogs,
  objects,
  drafts,
} from '../../infrastructure/db/schema'
import { PERMISSIONS, hasPermission } from '../../domain/org/permissions'
import { OperationError } from '../org/member-change'
import { getPlatformSettings } from '../settings/settings'
import { newId } from '../../infrastructure/ids'

export function account(user: { id: string; displayName: string; email: string }): AccountSummary {
  return {
    id: user.id,
    displayName: user.displayName.includes('@') ? '用户 ' + user.id.slice(-6) : user.displayName,
    emailHint: user.email.slice(0, 1) + '***@***',
  }
}

export function adminList(db: AppDb) {
  return db
    .select({
      id: adminUsers.id,
      email: adminUsers.email,
      displayName: adminUsers.displayName,
      createdAt: adminUsers.createdAt,
    })
    .from(adminUsers)
    .orderBy(adminUsers.createdAt)
    .all()
    .map((row) => ({ ...account(row), createdAt: row.createdAt }))
}

export function findUsers(db: AppDb, q: string) {
  return db
    .select({ id: users.id, displayName: users.displayName, email: users.email })
    .from(users)
    .where(
      q
        ? or(
            eq(users.id, q),
            eq(users.email, q),
            sql`instr(lower(${users.displayName}),lower(${q}))>0`,
          )
        : undefined,
    )
    .orderBy(users.displayName, users.id)
    .limit(30)
    .all()
    .map(account)
}

export function findOrg(db: AppDb, slug: string) {
  const org = db.select().from(orgs).where(eq(orgs.slug, slug)).get()
  if (!org) throw new OperationError(404, 'NOT_FOUND', '组织不存在')
  return org
}

export function orgSummaries(db: AppDb, slug?: string): AdminOrg[] {
  return db
    .select({
      org: orgs,
      count: sql<number>`(select count(*) from ${orgMembers} where ${orgMembers.orgId}=${orgs.id})`,
      files: sql<number>`(select count(*) from ${objects} where ${objects.orgId}=${orgs.id})`,
      size: sql<number>`(select coalesce(sum(${objects.size}),0) from ${objects} where ${objects.orgId}=${orgs.id}) + (select coalesce(sum(${drafts.size}),0) from ${drafts} where ${drafts.orgId}=${orgs.id})`,
    })
    .from(orgs)
    .where(slug ? eq(orgs.slug, slug) : undefined)
    .orderBy(desc(orgs.createdAt), orgs.id)
    .all()
    .map((row) => ({
      ...row.org,
      memberCount: row.count,
      usage: { storageUsed: row.size, objectCount: row.files },
    }))
}

export function createOrganization(db: AppDb, slug: string, name: string, ownerId: string) {
  if (db.select({ id: orgs.id }).from(orgs).where(eq(orgs.slug, slug)).get())
    throw new OperationError(409, 'CONFLICT', '组织标识已占用')
  const defaults = getPlatformSettings(db)
  const org = {
    id: newId(),
    name,
    slug,
    quotaObjectSize: defaults.defaultQuotaObjectSize,
    quotaStorage: defaults.defaultQuotaStorage,
    createdAt: new Date().toISOString(),
  }
  db.insert(orgs).values(org).run()
  db.insert(orgMembers).values({ orgId: org.id, userId: ownerId, role: 'owner' }).run()
  return org
}

export const rolePermissions = roleSchema.options.map((role) => ({
  role,
  permissions: PERMISSIONS.filter((point) => hasPermission(role, point)),
}))

export function listMembers(db: AppDb, orgId: string): AdminMember[] {
  return db
    .select({
      id: users.id,
      displayName: users.displayName,
      email: users.email,
      role: orgMembers.role,
    })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(eq(orgMembers.orgId, orgId))
    .orderBy(users.displayName, users.id)
    .all()
    .map((row) => {
      const { emailHint, displayName } = account(row)
      return { userId: row.id, role: row.role as Role, displayName, emailHint }
    })
}

// 用户提供的路径与归档名称不进入平台检索。仅显示系统生成的标识和固定的配置键。
export function listAudit(db: AppDb, f: AuditFilter): AuditPage {
  const log = auditLogs
  const actorName = sql<string>`case when ${log.action} like 'admin.%' then ${adminUsers.displayName} else ${users.displayName} end`
  const target = sql<
    string | null
  >`case when ${log.target}='settings' then 'settings' when length(${log.target})=26 and ${log.target} not glob '*[^0-9A-HJKMNP-TV-Z]*' then ${log.target} else null end`
  const search = (value: string) => value.trim().toLowerCase()
  const where = and(
    f.org ? eq(orgs.slug, f.org) : undefined,
    f.action ? eq(log.action, f.action) : undefined,
    f.result ? eq(log.result, f.result) : undefined,
    f.actor
      ? or(eq(log.actor, f.actor), sql`instr(lower(${actorName}),${search(f.actor)})>0`)
      : undefined,
    f.target ? sql`instr(lower(${target}),${search(f.target)})>0` : undefined,
    f.from ? gte(log.createdAt, new Date(f.from).toISOString()) : undefined,
    f.until ? lt(log.createdAt, new Date(f.until).toISOString()) : undefined,
  )
  const rows = db
    .select({
      id: log.id,
      actor: log.actor,
      actorName,
      org: orgs.slug,
      action: log.action,
      target,
      result: log.result,
      detail: log.detail,
      createdAt: log.createdAt,
      total: sql<number>`count(*) over()`,
    })
    .from(log)
    .leftJoin(orgs, eq(orgs.id, log.orgId))
    .leftJoin(users, eq(users.id, log.actor))
    .leftJoin(adminUsers, eq(adminUsers.id, log.actor))
    .where(where)
    .orderBy(desc(log.createdAt), desc(log.id))
    .limit(f.limit)
    .offset(f.offset)
    .all()
  return {
    total:
      rows[0]?.total ??
      (f.offset > 0
        ? db
            .select({ n: sql<number>`count(*)` })
            .from(log)
            .leftJoin(orgs, eq(orgs.id, log.orgId))
            .leftJoin(users, eq(users.id, log.actor))
            .leftJoin(adminUsers, eq(adminUsers.id, log.actor))
            .where(where)
            .get()!.n
        : 0),
    items: rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      actor: r.actor,
      actorName:
        r.actorName && !r.actorName.includes('@')
          ? r.actorName
          : r.actor === 'anonymous'
            ? '未登录'
            : '账号 ' + r.actor.slice(-6),
      org: r.org,
      action: r.action,
      target: r.target,
      detail: r.detail,
      result: r.result === 'failure' ? 'failure' : 'success',
    })),
  }
}
