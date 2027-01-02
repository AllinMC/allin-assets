import { and, asc, eq, lte } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { revisions, treeEntries, modelObjects } from '../../infrastructure/db/schema'
import type { RepoRow } from './repo'

export interface TreeEntry {
  modelFormat?: 'bbmodel'
  path: string
  kind: string
  sha256: string
  size: number
  /** 路径首次出现的时间（删除后重新创建会重新计算） */
  createdAt: string
  /** 路径内容最后一次变更的时间 */
  modifiedAt: string
}

export interface TreeResult {
  revision: number
  entries: TreeEntry[]
}

/** 路径过滤：空 = 全部；以 / 结尾按前缀；否则匹配自身或子目录 */
function matchesPath(path: string, filter: string): boolean {
  if (!filter) return true
  if (filter.endsWith('/')) return path.startsWith(filter)
  return path === filter || path.startsWith(`${filter}/`)
}

/**
 * 根据修订历史补齐每条路径的首次创建时间与最后修改时间。
 * 只遍历目标修订及之前的快照，路径被删除后重新出现会视为一次新建。
 */
function addFileTimestamps(
  db: AppDb,
  repoId: string,
  target: number,
  entries: Array<{ path: string; kind: string; sha256: string; size: number }>,
): TreeEntry[] {
  if (entries.length === 0) return []

  const targetPaths = new Set(entries.map((entry) => entry.path))
  const revisionRows = db
    .select({ number: revisions.number, createdAt: revisions.createdAt })
    .from(revisions)
    .where(and(eq(revisions.repoId, repoId), lte(revisions.number, target)))
    .orderBy(asc(revisions.number))
    .all()
  const fallbackTime = revisionRows[revisionRows.length - 1]?.createdAt ?? ''

  const historyRows = db
    .select({
      number: revisions.number,
      path: treeEntries.path,
      sha256: treeEntries.sha256,
    })
    .from(treeEntries)
    .innerJoin(revisions, eq(treeEntries.revisionId, revisions.id))
    .where(and(eq(revisions.repoId, repoId), lte(revisions.number, target)))
    .orderBy(asc(revisions.number), asc(treeEntries.path))
    .all()

  const snapshots = new Map<number, Map<string, string>>()
  for (const row of historyRows) {
    if (!targetPaths.has(row.path)) continue
    let snapshot = snapshots.get(row.number)
    if (!snapshot) {
      snapshot = new Map()
      snapshots.set(row.number, snapshot)
    }
    snapshot.set(row.path, row.sha256)
  }

  const states = new Map<string, { createdAt: string; modifiedAt: string; sha256: string }>()
  for (const revision of revisionRows) {
    const snapshot = snapshots.get(revision.number)
    for (const path of targetPaths) {
      const sha256 = snapshot?.get(path)
      const previous = states.get(path)
      if (!sha256) {
        if (previous) states.delete(path)
        continue
      }
      if (!previous) {
        states.set(path, {
          createdAt: revision.createdAt,
          modifiedAt: revision.createdAt,
          sha256,
        })
      } else if (previous.sha256 !== sha256) {
        states.set(path, {
          createdAt: previous.createdAt,
          modifiedAt: revision.createdAt,
          sha256,
        })
      }
    }
  }

  return entries.map((entry) => {
    const state = states.get(entry.path)
    return {
      ...entry,
      createdAt: state?.createdAt ?? fallbackTime,
      modifiedAt: state?.modifiedAt ?? fallbackTime,
    }
  })
}

/**
 * 读取仓库某修订的路径树。
 * rev 缺省 = 最新修订；仓库尚无修订时返回修订 0 的空树；修订不存在返回 null。
 */
export function getRepoTree(
  db: AppDb,
  repo: RepoRow,
  options: { rev?: number; path?: string },
): TreeResult | null {
  const latest = repo.nextRevision - 1
  const target = options.rev ?? latest
  if (target === 0) return { revision: 0, entries: [] }
  if (target > latest) return null

  const revision = db
    .select()
    .from(revisions)
    .where(and(eq(revisions.repoId, repo.id), eq(revisions.number, target)))
    .get()
  if (!revision) return null

  const filter = options.path?.trim() ?? ''
  const entries = db
    .select({
      path: treeEntries.path,
      kind: treeEntries.kind,
      sha256: treeEntries.sha256,
      size: treeEntries.size,
      project: modelObjects.sha256,
    })
    .from(treeEntries)
    .leftJoin(
      modelObjects,
      and(eq(modelObjects.orgId, repo.orgId), eq(modelObjects.sha256, treeEntries.sha256)),
    )
    .where(eq(treeEntries.revisionId, revision.id))
    .all()
    .map(({ project, ...file }) =>
      project && /\.json$/i.test(file.path) ? { ...file, modelFormat: 'bbmodel' as const } : file,
    )
    .filter((entry) => matchesPath(entry.path, filter))
    .sort((a, b) => a.path.localeCompare(b.path))

  return {
    revision: target,
    entries: addFileTimestamps(db, repo.id, target, entries),
  }
}
