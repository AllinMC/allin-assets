import { describe, expect, it } from 'bun:test'
import { countAdmins, ensureBootstrapAdminFromEnv } from '../src/application/admin/bootstrap'
import { getCookieValue, makeTestApp, postJson } from './helpers'

describe('管理端引导与平台配置', () => {
  it('无管理员时可 bootstrap 一次，再次调用返回 409', async () => {
    const { app } = makeTestApp()
    const body = { email: 'admin@example.com', password: 'adminpass123' }

    const first = await postJson(app, '/api/v1/admin/bootstrap', body)
    expect(first.status).toBe(201)

    const second = await postJson(app, '/api/v1/admin/bootstrap', body)
    expect(second.status).toBe(409)
  })

  it('管理端登录后可读写 settings，未登录返回 401', async () => {
    const { app } = makeTestApp()
    await postJson(app, '/api/v1/admin/bootstrap', {
      email: 'admin@example.com',
      password: 'adminpass123',
    })

    const anon = await app.request('/api/v1/admin/settings')
    expect(anon.status).toBe(401)

    const login = await postJson(app, '/api/v1/admin/login', {
      email: 'admin@example.com',
      password: 'adminpass123',
    })
    expect(login.status).toBe(200)

    const cookie = getCookieValue(login, 'admin_session')
    expect(cookie).toBeTruthy()
    const adminCookie = `admin_session=${cookie}`

    const getRes = await app.request('/api/v1/admin/settings', { headers: { cookie: adminCookie } })
    expect(getRes.status).toBe(200)
    const settings = (await getRes.json()) as {
      registrationEnabled: boolean
      defaultQuotaObjectSize: number | null
    }
    expect(settings.registrationEnabled).toBe(false)
    expect(settings.defaultQuotaObjectSize).toBeNull()

    const patchRes = await app.request('/api/v1/admin/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ registrationEnabled: true, defaultQuotaObjectSize: 1048576 }),
    })
    expect(patchRes.status).toBe(200)
    const patched = (await patchRes.json()) as {
      registrationEnabled: boolean
      defaultQuotaObjectSize: number | null
    }
    expect(patched.registrationEnabled).toBe(true)
    expect(patched.defaultQuotaObjectSize).toBe(1048576)
  })

  it('环境变量引导：无管理员时创建首个管理员', async () => {
    const { db } = makeTestApp()
    process.env.BOOTSTRAP_ADMIN_EMAIL = 'env@example.com'
    process.env.BOOTSTRAP_ADMIN_PASSWORD = 'envpass123'
    try {
      await ensureBootstrapAdminFromEnv(db)
      expect(countAdmins(db)).toBe(1)
    } finally {
      delete process.env.BOOTSTRAP_ADMIN_EMAIL
      delete process.env.BOOTSTRAP_ADMIN_PASSWORD
    }
  })
})
