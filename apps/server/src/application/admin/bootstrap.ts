import { sql } from 'drizzle-orm'
import { recordAudit } from '../audit/audit'
import type { AppDb } from '../../infrastructure/db/client'
import { adminUsers } from '../../infrastructure/db/schema'
import { newId } from '../../infrastructure/ids'

/** 管理端管理员数量 */
export function countAdmins(db: AppDb): number {
  return db
    .select({ n: sql<number>`count(*)` })
    .from(adminUsers)
    .get()!.n
}

export interface CreateAdminInput {
  email: string
  password: string
  displayName?: string
}

/** 创建管理员账号（管理端独立用户体系） */
export async function createAdmin(db: AppDb, input: CreateAdminInput) {
  const id = newId()
  const displayName = input.displayName ?? 'Admin'
  const passwordHash = await Bun.password.hash(input.password)
  // 哈希计算期间其他请求也可能通过初检，首个管理员只能在写事务内决定。
  return db.transaction(
    () => {
      if (countAdmins(db) > 0) return null
      db.insert(adminUsers)
        .values({
          id,
          email: input.email,
          displayName,
          passwordHash,
          createdAt: new Date().toISOString(),
        })
        .run()
      recordAudit(db, { actor: id, action: 'admin.bootstrap', target: id })
      return { id, email: input.email, displayName }
    },
    { behavior: 'immediate' },
  )
}

/**
 * 首次启动引导：环境变量提供管理员邮箱与口令且尚无管理员时，创建首个管理员。
 * 已有管理员则不动。
 */
export async function ensureBootstrapAdminFromEnv(db: AppDb): Promise<void> {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD
  if (!email || !password) return
  if (countAdmins(db) > 0) return
  await createAdmin(db, { email, password })
}
