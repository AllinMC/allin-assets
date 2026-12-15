import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import type { AppDb } from '../../infrastructure/db/client'
import { resolveAuthUser, type AuthUser } from '../../application/auth/session'

/** 用户端会话 Cookie 名 */
export const SESSION_COOKIE = 'allin_session'

/** 从 HTTP 请求解析用户：`Authorization: Bearer` 令牌优先，其次 `allin_session` Cookie 会话 */
export function getAuthUser(c: Context, db: AppDb): AuthUser | null {
  const authorization = c.req.header('authorization')
  const bearerToken = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : undefined

  return resolveAuthUser(db, { bearerToken, sessionToken: getCookie(c, SESSION_COOKIE) })
}
