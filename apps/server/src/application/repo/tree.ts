import { and, eq } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { revisions, treeEntries } from '../../infrastructure/db/schema'
import type { RepoRow } from './repo'

export interface TreeEntry {
  path: string
  kind: string
  sha256: string
  size: number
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
    })
    .from(treeEntries)
    .where(eq(treeEntries.revisionId, revision.id))
    .all()
    .filter((entry) => matchesPath(entry.path, filter))
    .sort((a, b) => a.path.localeCompare(b.path))

  return { revision: target, entries }
}
