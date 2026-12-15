import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { eq } from 'drizzle-orm'
import type { AppDb } from '../db/client'
import { sessions, tokens, users } from '../db/schema'
import { sha256Hex } from '../lib/crypto'

/** 用户端会话 Cookie 名 */
export const SESSION_COOKIE = 'allin_session'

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

/** 从请求解析用户：`Authorization: Bearer` 令牌优先，其次 `allin_session` Cookie 会话 */
export function getAuthUser(c: Context, db: AppDb): AuthUser | null {
  const now = new Date().toISOString()

  const authorization = c.req.header('authorization')
  if (authorization?.startsWith('Bearer ')) {
    const token = authorization.slice('Bearer '.length).trim()
    if (token) {
      const row = db
        .select()
        .from(tokens)
        .where(eq(tokens.tokenHash, sha256Hex(token)))
        .get()
      if (row && (!row.expiresAt || row.expiresAt > now)) {
        return findUserById(db, row.userId)
      }
    }
  }

  const cookie = getCookie(c, SESSION_COOKIE)
  if (cookie) {
    const row = db
      .select()
      .from(sessions)
      .where(eq(sessions.id, sha256Hex(cookie)))
      .get()
    if (row && row.expiresAt > now) {
      return findUserById(db, row.userId)
    }
  }

  return null
}
