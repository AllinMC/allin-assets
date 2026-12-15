import { and, eq } from 'drizzle-orm'
import type { Role } from '@allin-assets/protocol'
import type { AppDb } from '../../infrastructure/db/client'
import { orgMembers, orgs } from '../../infrastructure/db/schema'

/** 用户在某组织（按 slug）的成员关系 */
export interface OrgMembership {
  org: typeof orgs.$inferSelect
  role: Role
}

/** 解析组织成员关系；非成员返回 null（对外统一表现为 404，不暴露组织是否存在） */
export function getOrgMembership(db: AppDb, userId: string, slug: string): OrgMembership | null {
  const org = db.select().from(orgs).where(eq(orgs.slug, slug)).get()
  if (!org) return null

  const member = db
    .select()
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, org.id), eq(orgMembers.userId, userId)))
    .get()
  if (!member) return null

  return { org, role: member.role as Role }
}
