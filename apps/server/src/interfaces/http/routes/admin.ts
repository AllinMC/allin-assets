import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { eq } from 'drizzle-orm'
import {
  adminBootstrapRequestSchema,
  adminLoginRequestSchema,
  patchPlatformSettingsRequestSchema,
} from '@allin-assets/protocol'
import type { AppDb } from '../../../infrastructure/db/client'
import { adminSessions, adminUsers } from '../../../infrastructure/db/schema'
import { randomToken, sha256Hex } from '../../../infrastructure/crypto'
import { apiError } from '../http-error'
import { getAdminUser, ADMIN_SESSION_COOKIE } from '../admin-context'
import { countAdmins, createAdmin } from '../../../application/admin/bootstrap'
import { getPlatformSettings, patchPlatformSettings } from '../../../application/settings/settings'

const ADMIN_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** 管理端路由（独立用户体系，挂载在 /api/v1/admin） */
export function adminRoutes(db: AppDb) {
  const app = new Hono()

  // 管理端登录
  app.post('/login', async (c) => {
    const parsed = adminLoginRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const row = db.select().from(adminUsers).where(eq(adminUsers.email, parsed.data.email)).get()
    if (!row) return apiError(c, 401, 'UNAUTHENTICATED', '邮箱或密码不正确')

    const ok = await Bun.password.verify(parsed.data.password, row.passwordHash)
    if (!ok) return apiError(c, 401, 'UNAUTHENTICATED', '邮箱或密码不正确')

    const token = randomToken()
    const now = new Date()
    db.insert(adminSessions)
      .values({
        id: sha256Hex(token),
        adminUserId: row.id,
        expiresAt: new Date(now.getTime() + ADMIN_SESSION_TTL_MS).toISOString(),
        createdAt: now.toISOString(),
      })
      .run()

    setCookie(c, ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
    })

    return c.json({ admin: { id: row.id, email: row.email, displayName: row.displayName } })
  })

  // 管理端登出
  app.post('/logout', (c) => {
    const cookie = getCookie(c, ADMIN_SESSION_COOKIE)
    if (cookie)
      db.delete(adminSessions)
        .where(eq(adminSessions.id, sha256Hex(cookie)))
        .run()
    deleteCookie(c, ADMIN_SESSION_COOKIE, { path: '/' })
    return c.json({ ok: true })
  })

  // 一次性管理员引导：仅当尚无管理员时可用
  app.post('/bootstrap', async (c) => {
    if (countAdmins(db) > 0) {
      return apiError(c, 409, 'CONFLICT', '管理员已存在，引导不可重复执行')
    }

    const parsed = adminBootstrapRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const admin = await createAdmin(db, parsed.data)
    return c.json({ admin }, 201)
  })

  // 读取平台配置（需管理端会话）
  app.get('/settings', (c) => {
    const admin = getAdminUser(c, db)
    if (!admin) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')
    return c.json(getPlatformSettings(db))
  })

  // 修改平台配置（注册开关、默认组织配额）
  app.patch('/settings', async (c) => {
    const admin = getAdminUser(c, db)
    if (!admin) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const parsed = patchPlatformSettingsRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    )
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    patchPlatformSettings(db, parsed.data)
    return c.json(getPlatformSettings(db))
  })

  return app
}
