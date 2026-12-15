import { eq } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { sessions, tokens, users } from '../../infrastructure/db/schema'
import { sha256Hex } from '../../infrastructure/crypto'

/** 已认证的用户（响应中不含口令哈希） */
export interface AuthUser {
  id: string
  email: string
  displayName: string
}

function findUserById(db: AppDb, id: string): AuthUser | null {
  const row = db.select().from(users).where(eq(users.id, id)).get()
  if (!row) return null
  return { id: row.id, email: row.email, displayName: row.displayName }
}

/** 用个人访问令牌（Bearer token）解析用户 */
export function findUserByAccessToken(db: AppDb, token: string): AuthUser | null {
  const row = db
    .select()
    .from(tokens)
    .where(eq(tokens.tokenHash, sha256Hex(token)))
    .get()
  if (!row) return null
  if (row.expiresAt && row.expiresAt <= new Date().toISOString()) return null
  return findUserById(db, row.userId)
}

/** 用 Web 会话令牌（Cookie 值）解析用户 */
export function findUserBySessionToken(db: AppDb, token: string): AuthUser | null {
  const row = db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sha256Hex(token)))
    .get()
  if (!row || row.expiresAt <= new Date().toISOString()) return null
  return findUserById(db, row.userId)
}

/** 依次尝试 Bearer 令牌与 Web 会话令牌解析用户 */
export function resolveAuthUser(
  db: AppDb,
  input: { bearerToken?: string; sessionToken?: string },
): AuthUser | null {
  if (input.bearerToken) {
    const user = findUserByAccessToken(db, input.bearerToken)
    if (user) return user
  }
  if (input.sessionToken) return findUserBySessionToken(db, input.sessionToken)
  return null
}
