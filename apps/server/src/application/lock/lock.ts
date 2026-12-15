import { and, eq } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { locks } from '../../infrastructure/db/schema'
import { newId } from '../../infrastructure/ids'
import { recordAudit } from '../audit/audit'

export type LockRow = typeof locks.$inferSelect

/** 文件锁默认有效期：24 小时 */
export const LOCK_TTL_MS = 24 * 60 * 60 * 1000

/** 仓库当前有效（未过期）的锁，按路径排序 */
export function listActiveLocks(db: AppDb, repoId: string, now: Date = new Date()): LockRow[] {
  const current = now.toISOString()
  return db
    .select()
    .from(locks)
    .where(eq(locks.repoId, repoId))
    .all()
    .filter((lock) => lock.expiresAt > current)
    .sort((a, b) => a.path.localeCompare(b.path))
}

/** 某路径当前有效的锁（无则 null） */
export function getActiveLock(
  db: AppDb,
  repoId: string,
  path: string,
  now: Date = new Date(),
): LockRow | null {
  const current = now.toISOString()
  return (
    db
      .select()
      .from(locks)
      .where(and(eq(locks.repoId, repoId), eq(locks.path, path)))
      .all()
      .find((lock) => lock.expiresAt > current) ?? null
  )
}

/** 返回给定路径中被「他人」持有的有效锁（用于提交 / 合并时阻塞） */
export function findLocksHeldByOthers(
  db: AppDb,
  repoId: string,
  paths: string[],
  holderId: string,
  now: Date = new Date(),
): LockRow[] {
  const current = now.toISOString()
  const pathSet = new Set(paths)
  return db
    .select()
    .from(locks)
    .where(eq(locks.repoId, repoId))
    .all()
    .filter(
      (lock) => lock.expiresAt > current && lock.holderId !== holderId && pathSet.has(lock.path),
    )
}

export type AcquireLockResult =
  { status: 'created' | 'refreshed'; lock: LockRow } | { status: 'conflict'; message: string }

/** 加锁：他人持有效锁 → 冲突；自己持有 → 续期；过期锁自动清理 */
export function acquireLock(
  db: AppDb,
  repo: { id: string; orgId: string },
  userId: string,
  path: string,
  now: Date = new Date(),
): AcquireLockResult {
  const active = getActiveLock(db, repo.id, path, now)
  if (active) {
    if (active.holderId !== userId) {
      return { status: 'conflict', message: `路径已被锁定：${path}` }
    }
    const expiresAt = new Date(now.getTime() + LOCK_TTL_MS).toISOString()
    db.update(locks).set({ expiresAt }).where(eq(locks.id, active.id)).run()
    return { status: 'refreshed', lock: { ...active, expiresAt } }
  }

  // 清理同路径的过期锁
  const current = now.toISOString()
  for (const stale of db
    .select()
    .from(locks)
    .where(and(eq(locks.repoId, repo.id), eq(locks.path, path)))
    .all()) {
    if (stale.expiresAt <= current) db.delete(locks).where(eq(locks.id, stale.id)).run()
  }

  const lock: LockRow = {
    id: newId(),
    repoId: repo.id,
    path,
    holderId: userId,
    expiresAt: new Date(now.getTime() + LOCK_TTL_MS).toISOString(),
  }
  db.insert(locks).values(lock).run()
  recordAudit(db, { orgId: repo.orgId, actor: userId, action: 'lock.create', target: path })
  return { status: 'created', lock }
}

export type ReleaseLockResult = { status: 'ok' } | { status: 'not-found' } | { status: 'forbidden' }

/** 解锁：持锁人或拥有 lock.force 权限的人可解锁 */
export function releaseLock(
  db: AppDb,
  repo: { id: string; orgId: string },
  lockId: string,
  userId: string,
  canForce: boolean,
): ReleaseLockResult {
  const lock = db
    .select()
    .from(locks)
    .where(and(eq(locks.id, lockId), eq(locks.repoId, repo.id)))
    .get()
  if (!lock) return { status: 'not-found' }
  if (lock.holderId !== userId && !canForce) return { status: 'forbidden' }

  db.delete(locks).where(eq(locks.id, lock.id)).run()
  recordAudit(db, { orgId: repo.orgId, actor: userId, action: 'lock.delete', target: lock.path })
  return { status: 'ok' }
}
