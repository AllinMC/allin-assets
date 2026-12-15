import type { AppDb } from '../../infrastructure/db/client'
import { adminUsers } from '../../infrastructure/db/schema'
import { newId } from '../../infrastructure/ids'

/** 管理端管理员数量 */
export function countAdmins(db: AppDb): number {
  return db.select().from(adminUsers).all().length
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
  db.insert(adminUsers)
    .values({
      id,
      email: input.email,
      displayName,
      passwordHash: await Bun.password.hash(input.password),
      createdAt: new Date().toISOString(),
    })
    .run()
  return { id, email: input.email, displayName }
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
