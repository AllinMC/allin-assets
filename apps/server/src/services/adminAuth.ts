import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { eq } from 'drizzle-orm'
import type { AppDb } from '../db/client'
import { adminSessions, adminUsers } from '../db/schema'
import { sha256Hex } from '../lib/crypto'

/** 管理端会话 Cookie 名（与管理端独立用户体系配套） */
export const ADMIN_SESSION_COOKIE = 'admin_session'

/** 管理端已登录的管理员 */
export interface AdminUser {
  id: string
  email: string
  displayName: string
}

/** 从管理端会话 Cookie 解析管理员；未登录 / 过期返回 null */
export function getAdminUser(c: Context, db: AppDb): AdminUser | null {
  const cookie = getCookie(c, ADMIN_SESSION_COOKIE)
  if (!cookie) return null

  const session = db
    .select()
    .from(adminSessions)
    .where(eq(adminSessions.id, sha256Hex(cookie)))
    .get()
  if (!session || session.expiresAt <= new Date().toISOString()) return null

  const admin = db.select().from(adminUsers).where(eq(adminUsers.id, session.adminUserId)).get()
  if (!admin) return null
  return { id: admin.id, email: admin.email, displayName: admin.displayName }
}
