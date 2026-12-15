import { eq } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { adminSessions, adminUsers } from '../../infrastructure/db/schema'
import { sha256Hex } from '../../infrastructure/crypto'

/** 管理端已登录的管理员 */
export interface AdminUser {
  id: string
  email: string
  displayName: string
}

/** 用管理端会话令牌（Cookie 值）解析管理员；未登录 / 过期返回 null */
export function findAdminBySessionToken(db: AppDb, token: string): AdminUser | null {
  const session = db
    .select()
    .from(adminSessions)
    .where(eq(adminSessions.id, sha256Hex(token)))
    .get()
  if (!session || session.expiresAt <= new Date().toISOString()) return null

  const admin = db.select().from(adminUsers).where(eq(adminUsers.id, session.adminUserId)).get()
  if (!admin) return null
  return { id: admin.id, email: admin.email, displayName: admin.displayName }
}
