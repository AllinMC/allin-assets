import type { AppDb } from '../../infrastructure/db/client'
import type { RepoRow } from './repo'
import { getRevisionByNumber, getTreeEntries } from './revision'

/** 差异条目：path + 动作 + 前后对象引用 */
export interface DiffEntry {
  path: string
  action: 'add' | 'modify' | 'delete'
  before: { sha256: string; size: number } | null
  after: { sha256: string; size: number } | null
}

export interface DiffResult {
  from: number
  to: number
  entries: DiffEntry[]
}

/** 读取某修订的树快照（修订 0 = 空树）；修订不存在返回 null */
function snapshot(
  db: AppDb,
  repo: RepoRow,
  rev: number,
): Map<string, { sha256: string; size: number }> | null {
  const map = new Map<string, { sha256: string; size: number }>()
  if (rev === 0) return map
  const revision = getRevisionByNumber(db, repo.id, rev)
  if (!revision) return null
  for (const entry of getTreeEntries(db, revision.id)) {
    map.set(entry.path, { sha256: entry.sha256, size: entry.size })
  }
  return map
}

/** 计算两个修订之间的差异（from → to）；任一修订不存在返回 null */
export function diffRevisions(
  db: AppDb,
  repo: RepoRow,
  from: number,
  to: number,
): DiffResult | null {
  const latest = repo.nextRevision - 1
  if (from < 0 || to < 0 || from > latest || to > latest) return null

  const before = snapshot(db, repo, from)
  const after = snapshot(db, repo, to)
  if (!before || !after) return null

  const paths = new Set([...before.keys(), ...after.keys()])
  const entries: DiffEntry[] = []
  for (const path of paths) {
    const oldEntry = before.get(path) ?? null
    const newEntry = after.get(path) ?? null
    if (!oldEntry && newEntry) {
      entries.push({ path, action: 'add', before: null, after: newEntry })
    } else if (oldEntry && !newEntry) {
      entries.push({ path, action: 'delete', before: oldEntry, after: null })
    } else if (
      oldEntry &&
      newEntry &&
      (oldEntry.sha256 !== newEntry.sha256 || oldEntry.size !== newEntry.size)
    ) {
      entries.push({ path, action: 'modify', before: oldEntry, after: newEntry })
    }
  }
  entries.sort((a, b) => a.path.localeCompare(b.path))
  return { from, to, entries }
}
