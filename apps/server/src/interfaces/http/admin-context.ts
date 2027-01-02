import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import type { AppDb } from '../../infrastructure/db/client'
import { findAdminBySessionToken, type AdminUser } from '../../application/admin/admin-session'

/** 管理端会话 Cookie 名（与管理端独立用户体系配套） */
export const ADMIN_SESSION_COOKIE = 'admin_session'

/** 从管理端会话 Cookie 解析管理员 */
export function getAdminUser(c: Context, db: AppDb): AdminUser | null {
  const token = getCookie(c, ADMIN_SESSION_COOKIE)
  if (!token) return null
  const admin = findAdminBySessionToken(db, token)
  const expected = c.req.header('x-admin-id')
  return expected && expected !== admin?.id ? null : admin
}
