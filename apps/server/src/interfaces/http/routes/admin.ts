import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { eq } from 'drizzle-orm'
import { adminBootstrapRequestSchema, adminLoginRequestSchema } from '@allin-assets/protocol'
import type { AppDb } from '../../../infrastructure/db/client'
import { adminSessions, adminUsers } from '../../../infrastructure/db/schema'
import { randomToken, sha256Hex } from '../../../infrastructure/crypto'
import { apiError } from '../http-error'
import { getAdminUser, ADMIN_SESSION_COOKIE } from '../admin-context'
import { countAdmins, createAdmin } from '../../../application/admin/bootstrap'
import { account } from '../../../application/admin/console'
import { recordAudit } from '../../../application/audit/audit'
import { consoleRoutes } from './admin-console'

const ADMIN_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** 管理端路由（独立用户体系，挂载在 /api/v1/admin） */
export function adminRoutes(db: AppDb) {
  const app = new Hono()

  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    if (c.req.header('authorization') !== undefined)
      return apiError(c, 401, 'UNAUTHENTICATED', '请使用管理端会话')
    if (c.req.method !== 'GET') {
      const origin = c.req.header('origin')
      const site = c.req.header('sec-fetch-site')
      if (
        (origin && origin !== new URL(c.req.url).origin) ||
        (site && site !== 'same-origin' && site !== 'none')
      )
        return apiError(c, 403, 'FORBIDDEN', '请求来源无效')
    }
    await next()
  })
  app.get('/session', (c) => {
    const admin = getAdminUser(c, db)
    return c.json({ admin: admin ? account(admin) : null, needsBootstrap: countAdmins(db) === 0 })
  })

  // 管理端登录
  app.post('/login', async (c) => {
    const parsed = adminLoginRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const row = db.select().from(adminUsers).where(eq(adminUsers.email, parsed.data.email)).get()
    if (!row || !(await Bun.password.verify(parsed.data.password, row.passwordHash))) {
      recordAudit(db, {
        actor: 'anonymous',
        action: 'admin.login',
        result: 'failure',
        detail: '登录失败',
      })
      return apiError(c, 401, 'UNAUTHENTICATED', '邮箱或密码不正确')
    }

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
      sameSite: 'Strict',
      secure: new URL(c.req.url).protocol === 'https:',
      path: '/api/v1/admin',
      maxAge: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
    })

    recordAudit(db, { actor: row.id, action: 'admin.login' })
    return c.json({ admin: account(row) })
  })

  // 管理端登出
  app.post('/logout', (c) => {
    const admin = getAdminUser(c, db)
    if (admin) recordAudit(db, { actor: admin.id, action: 'admin.logout' })
    const cookie = getCookie(c, ADMIN_SESSION_COOKIE)
    if (cookie)
      db.delete(adminSessions)
        .where(eq(adminSessions.id, sha256Hex(cookie)))
        .run()
    deleteCookie(c, ADMIN_SESSION_COOKIE, { path: '/api/v1/admin' })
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
    if (!admin) return apiError(c, 409, 'CONFLICT', '已有管理员，请登录')
    return c.json({ admin: account(admin) }, 201)
  })

  app.route('/', consoleRoutes(db))
  return app
}
