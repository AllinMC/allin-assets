import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { and, eq } from 'drizzle-orm'
import {
  createTokenRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
} from '@allin-assets/protocol'
import type { AppDb } from '../../../infrastructure/db/client'
import { orgMembers, orgs, sessions, tokens, users } from '../../../infrastructure/db/schema'
import { randomToken, sha256Hex } from '../../../infrastructure/crypto'
import { apiError } from '../http-error'
import { newId } from '../../../infrastructure/ids'
import { getAuthUser, SESSION_COOKIE } from '../auth-context'
import { recordAudit } from '../../../application/audit/audit'
import { getPlatformSettings } from '../../../application/settings/settings'

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** 用户端认证路由（挂载在 /api/v1/auth） */
export function authRoutes(db: AppDb) {
  const app = new Hono()

  // 注册：受管理端的「公开注册」开关控制
  app.post('/register', async (c) => {
    const parsed = registerRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    if (!getPlatformSettings(db).registrationEnabled) {
      return apiError(c, 403, 'REGISTRATION_DISABLED', '公开注册已关闭')
    }

    const { email, password, displayName } = parsed.data
    const existing = db.select().from(users).where(eq(users.email, email)).get()
    if (existing) return apiError(c, 409, 'CONFLICT', '该邮箱已注册')

    const id = newId()
    db.insert(users)
      .values({
        id,
        email,
        displayName,
        passwordHash: await Bun.password.hash(password),
        createdAt: new Date().toISOString(),
      })
      .run()

    return c.json({ user: { id, email, displayName } }, 201)
  })

  // 登录：校验口令后创建会话并下发 Cookie
  app.post('/login', async (c) => {
    const parsed = loginRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const row = db.select().from(users).where(eq(users.email, parsed.data.email)).get()
    if (!row) return apiError(c, 401, 'UNAUTHENTICATED', '邮箱或密码不正确')

    const ok = await Bun.password.verify(parsed.data.password, row.passwordHash)
    if (!ok) return apiError(c, 401, 'UNAUTHENTICATED', '邮箱或密码不正确')

    const token = randomToken()
    const now = new Date()
    db.insert(sessions)
      .values({
        id: sha256Hex(token),
        userId: row.id,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
        createdAt: now.toISOString(),
      })
      .run()

    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    })

    recordAudit(db, { actor: row.id, action: 'auth.login' })
    return c.json({ user: { id: row.id, email: row.email, displayName: row.displayName } })
  })

  // 登出：删除会话并清 Cookie
  app.post('/logout', (c) => {
    const cookie = getCookie(c, SESSION_COOKIE)
    if (cookie)
      db.delete(sessions)
        .where(eq(sessions.id, sha256Hex(cookie)))
        .run()
    deleteCookie(c, SESSION_COOKIE, { path: '/' })
    return c.json({ ok: true })
  })

  // 当前用户与所属组织
  app.get('/me', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const memberships = db
      .select({ id: orgs.id, slug: orgs.slug, name: orgs.name, role: orgMembers.role })
      .from(orgMembers)
      .innerJoin(orgs, eq(orgMembers.orgId, orgs.id))
      .where(eq(orgMembers.userId, user.id))
      .all()

    return c.json({ user, orgs: memberships })
  })

  // 创建 CLI 个人访问令牌（明文只返回一次）
  app.post('/tokens', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const parsed = createTokenRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const token = `aa_${randomToken()}`
    const id = newId()
    db.insert(tokens)
      .values({
        id,
        userId: user.id,
        name: parsed.data.name,
        tokenHash: sha256Hex(token),
        expiresAt: parsed.data.expiresAt ?? null,
        createdAt: new Date().toISOString(),
      })
      .run()

    c.header('Cache-Control', 'no-store')
    return c.json({ id, token }, 201)
  })

  // 令牌列表（不回显明文 / 哈希）
  app.get('/tokens', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const items = db
      .select({
        id: tokens.id,
        name: tokens.name,
        expiresAt: tokens.expiresAt,
        createdAt: tokens.createdAt,
      })
      .from(tokens)
      .where(eq(tokens.userId, user.id))
      .all()

    return c.json({ items })
  })

  // 删除自己的某个令牌
  app.delete('/tokens/:id', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    db.delete(tokens)
      .where(and(eq(tokens.id, c.req.param('id')), eq(tokens.userId, user.id)))
      .run()

    return c.json({ ok: true })
  })

  return app
}
