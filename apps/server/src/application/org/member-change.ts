import { and, eq, ne } from 'drizzle-orm'
import type { Role } from '@allin-assets/protocol'
import type { AppDb } from '../../infrastructure/db/client'
import { orgMembers, users } from '../../infrastructure/db/schema'
import { recordAudit } from '../audit/audit'
import { hasPermission } from '../../domain/org/permissions'

export class OperationError extends Error {
  constructor(
    readonly status: 401 | 403 | 404 | 409 | 422,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export function resolveMember(db: AppDb, userId?: string, email?: string) {
  const user = db
    .select({ id: users.id })
    .from(users)
    .where(userId ? eq(users.id, userId) : eq(users.email, email ?? ''))
    .get()
  if (!user) throw new OperationError(404, 'NOT_FOUND', '找不到已注册的用户')
  return user.id
}

type Change = { op: 'add' | 'role'; role: Role } | { op: 'remove' }
/** 两个入口在同一写事务内重新核对组织、操作者与最后一名所有者。 */
export function changeMember(
  db: AppDb,
  orgId: string,
  userId: string,
  change: Change,
  orgActor?: string,
) {
  const match = (id: string) => and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, id))
  const membership = (id: string) => db.select().from(orgMembers).where(match(id)).get()
  const before = membership(userId)
  const next = change.op === 'remove' ? null : change.role
  if (orgActor) {
    const actor = membership(orgActor)
    if (
      !actor ||
      !hasPermission(actor.role as Role, 'member.manage') ||
      (actor.role !== 'owner' && (before?.role === 'owner' || next === 'owner'))
    )
      throw new OperationError(403, 'FORBIDDEN', '无权管理该成员')
  }
  if (change.op === 'add') {
    if (before) throw new OperationError(409, 'CONFLICT', '该用户已是组织成员')
    db.insert(orgMembers).values({ orgId, userId, role: change.role }).run()
  } else {
    if (!before) throw new OperationError(404, 'NOT_FOUND', '成员不存在')
    if (before.role === 'owner' && next !== 'owner') {
      const other = db
        .select({ id: orgMembers.userId })
        .from(orgMembers)
        .where(
          and(
            eq(orgMembers.orgId, orgId),
            eq(orgMembers.role, 'owner'),
            ne(orgMembers.userId, userId),
          ),
        )
        .get()
      if (!other) throw new OperationError(409, 'CONFLICT', '请先指定另一名所有者')
    }
    if (change.op === 'remove') db.delete(orgMembers).where(match(userId)).run()
    else db.update(orgMembers).set({ role: change.role }).where(match(userId)).run()
  }
  const detail = [before?.role, next].filter(Boolean).join(' → ')
  if (orgActor)
    recordAudit(db, {
      actor: orgActor,
      orgId,
      action: 'member.' + change.op,
      target: userId,
      detail,
    })
  return detail
}
