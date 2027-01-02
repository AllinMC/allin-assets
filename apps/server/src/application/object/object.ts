import { and, eq, sql } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { objects, drafts } from '../../infrastructure/db/schema'
import { exceedsObjectSizeQuota, exceedsStorageQuota } from '../../domain/org/quota'

export type ObjectRow = typeof objects.$inferSelect

/** 组织配额相关字段 */
export interface QuotaOrg {
  id: string
  quotaObjectSize: number | null
  quotaStorage: number | null
}

/** 取组织内的对象记录；不存在返回 null */
export function getObjectRecord(db: AppDb, orgId: string, sha256: string): ObjectRow | null {
  return (
    db
      .select()
      .from(objects)
      .where(and(eq(objects.orgId, orgId), eq(objects.sha256, sha256)))
      .get() ?? null
  )
}

/** 组织已用容量与对象数量 */
export interface OrgObjectStats {
  storageUsed: number
  objectCount: number
}

/** 组织对象用量统计（容量字节数 + 去重后对象数） */
export function getOrgObjectStats(db: AppDb, orgId: string): OrgObjectStats {
  const row = db
    .select({
      total: sql<number>`coalesce(sum(${objects.size}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(objects)
    .where(eq(objects.orgId, orgId))
    .get()
  const privateBytes =
    db
      .select({ bytes: sql<number>`coalesce(sum(${drafts.size}),0)` })
      .from(drafts)
      .where(eq(drafts.orgId, orgId))
      .get()?.bytes ?? 0
  return { storageUsed: (row?.total ?? 0) + privateBytes, objectCount: row?.count ?? 0 }
}

/** 组织已用容量 = 组织内对象大小之和 */
export function getOrgObjectUsage(db: AppDb, orgId: string): number {
  return getOrgObjectStats(db, orgId).storageUsed
}

export type CommitObjectResult =
  | { status: 'stored' | 'dedup'; sha256: string; size: number }
  | { status: 'quota-object' }
  | { status: 'quota-storage' }

/**
 * 登记已校验过的对象：去重 → 配额校验 → 插入。
 * 全部是同步 SQLite 调用，单线程执行下即可视为原子。
 */
export function commitObject(
  db: AppDb,
  org: QuotaOrg,
  input: { sha256: string; size: number; storageKey: string },
): CommitObjectResult {
  const existing = getObjectRecord(db, org.id, input.sha256)
  if (existing) return { status: 'dedup', sha256: existing.sha256, size: existing.size }

  if (exceedsObjectSizeQuota(input.size, org.quotaObjectSize)) return { status: 'quota-object' }
  if (exceedsStorageQuota(getOrgObjectUsage(db, org.id), input.size, org.quotaStorage)) {
    return { status: 'quota-storage' }
  }

  db.insert(objects)
    .values({
      orgId: org.id,
      sha256: input.sha256,
      size: input.size,
      storage: input.storageKey,
      createdAt: new Date().toISOString(),
    })
    .run()
  return { status: 'stored', sha256: input.sha256, size: input.size }
}
