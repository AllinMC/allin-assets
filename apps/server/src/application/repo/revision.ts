import { and, asc, desc, eq } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { revisions, treeEntries } from '../../infrastructure/db/schema'

export type RevisionRow = typeof revisions.$inferSelect

/** 某修订下的一条树项 */
export interface TreeEntryRow {
  path: string
  kind: string
  sha256: string
  size: number
}

/** 修订历史（按修订号倒序） */
export function listRevisions(db: AppDb, repoId: string, limit = 50): RevisionRow[] {
  return db
    .select()
    .from(revisions)
    .where(eq(revisions.repoId, repoId))
    .orderBy(desc(revisions.number))
    .limit(limit)
    .all()
}

/** 按修订号找修订；不存在返回 null */
export function getRevisionByNumber(db: AppDb, repoId: string, number: number): RevisionRow | null {
  return (
    db
      .select()
      .from(revisions)
      .where(and(eq(revisions.repoId, repoId), eq(revisions.number, number)))
      .get() ?? null
  )
}

/** 某修订的完整路径树（按 path 排序） */
export function getTreeEntries(db: AppDb, revisionId: string): TreeEntryRow[] {
  return db
    .select({
      path: treeEntries.path,
      kind: treeEntries.kind,
      sha256: treeEntries.sha256,
      size: treeEntries.size,
    })
    .from(treeEntries)
    .where(eq(treeEntries.revisionId, revisionId))
    .orderBy(asc(treeEntries.path))
    .all()
}
