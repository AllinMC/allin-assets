import { and, asc, eq } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { repos } from '../../infrastructure/db/schema'
import { newId } from '../../infrastructure/ids'

export type RepoRow = typeof repos.$inferSelect

/** 仓库详情（对外响应形状） */
export interface RepoInfo {
  id: string
  orgId: string
  slug: string
  name: string
  /** 最新修订号；0 表示尚无修订 */
  latestRevision: number
}

export function toRepoInfo(row: RepoRow): RepoInfo {
  return {
    id: row.id,
    orgId: row.orgId,
    slug: row.slug,
    name: row.name,
    latestRevision: row.nextRevision - 1,
  }
}

/** 列出组织下的仓库（按 slug 排序） */
export function listRepoInfos(db: AppDb, orgId: string): RepoInfo[] {
  return db
    .select()
    .from(repos)
    .where(eq(repos.orgId, orgId))
    .orderBy(asc(repos.slug))
    .all()
    .map(toRepoInfo)
}

/** 按 slug 找仓库（org 范围内）；不存在返回 null */
export function getRepoBySlug(db: AppDb, orgId: string, slug: string): RepoRow | null {
  return (
    db
      .select()
      .from(repos)
      .where(and(eq(repos.orgId, orgId), eq(repos.slug, slug)))
      .get() ?? null
  )
}

/** 创建仓库（slug 组织内唯一）；冲突返回 null */
export function createRepo(
  db: AppDb,
  input: { orgId: string; slug: string; name: string },
): RepoInfo | null {
  if (getRepoBySlug(db, input.orgId, input.slug)) return null
  const id = newId()
  db.insert(repos)
    .values({
      id,
      orgId: input.orgId,
      slug: input.slug,
      name: input.name,
      nextRevision: 1,
      createdAt: new Date().toISOString(),
    })
    .run()
  return { id, orgId: input.orgId, slug: input.slug, name: input.name, latestRevision: 0 }
}
