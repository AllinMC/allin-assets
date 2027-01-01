import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import type { AppDb } from '../../infrastructure/db/client'
import { resolveAuthUser, type AuthUser } from '../../application/auth/session'

/** 用户端会话 Cookie 名 */
export const SESSION_COOKIE = 'allin_session'

export function bearerToken(c: Context) {
  return /^Bearer\s+(\S+)$/i.exec(c.req.header('authorization') ?? '')?.[1]
}

/** 从 HTTP 请求解析用户：`Authorization: Bearer` 显式凭据优先，缺省才用 `allin_session` Cookie 会话 */
export function getAuthUser(c: Context, db: AppDb): AuthUser | null {
  const authorization = c.req.header('authorization')
  if (authorization !== undefined) {
    const token = bearerToken(c)
    return token ? resolveAuthUser(db, { bearerToken: token }) : null
  }
  return resolveAuthUser(db, { sessionToken: getCookie(c, SESSION_COOKIE) })
}
