import { describe, expect, it } from 'bun:test'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { getCookieValue, makeTestApp, postJson } from './helpers'

const user = { email: 'a@example.com', password: 'password123', displayName: 'A' }

describe('auth 注册开关', () => {
  it('默认关闭公开注册时 register 返回 403 REGISTRATION_DISABLED', async () => {
    const { app } = makeTestApp()
    const res = await postJson(app, '/api/v1/auth/register', user)
    expect(res.status).toBe(403)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('REGISTRATION_DISABLED')
  })

  it('打开注册开关后可以注册并登录，me 返回用户与组织', async () => {
    const { app, db } = makeTestApp()
    patchPlatformSettings(db, { registrationEnabled: true })

    const reg = await postJson(app, '/api/v1/auth/register', user)
    expect(reg.status).toBe(201)

    const login = await postJson(app, '/api/v1/auth/login', {
      email: user.email,
      password: user.password,
    })
    expect(login.status).toBe(200)

    const cookie = getCookieValue(login, 'allin_session')
    expect(cookie).toBeTruthy()

    const me = await app.request('/api/v1/auth/me', {
      headers: { cookie: `allin_session=${cookie}` },
    })
    expect(me.status).toBe(200)
    const meBody = (await me.json()) as { user: { email: string }; orgs: unknown[] }
    expect(meBody.user.email).toBe(user.email)
    expect(meBody.orgs.length).toBe(0)
  })
})

describe('auth 令牌', () => {
  it('创建令牌后可用 Bearer 鉴权，删除后失效', async () => {
    const { app, db } = makeTestApp()
    patchPlatformSettings(db, { registrationEnabled: true })
    await postJson(app, '/api/v1/auth/register', user)
    const login = await postJson(app, '/api/v1/auth/login', {
      email: user.email,
      password: user.password,
    })
    const cookie = `allin_session=${getCookieValue(login, 'allin_session')}`

    const created = await postJson(app, '/api/v1/auth/tokens', { name: 'CLI token' }, { cookie })
    expect(created.status).toBe(201)
    const createdBody = (await created.json()) as { id: string; token: string }
    expect(createdBody.token.startsWith('aa_')).toBe(true)

    const meByToken = await app.request('/api/v1/auth/me', {
      headers: { authorization: `Bearer ${createdBody.token}` },
    })
    expect(meByToken.status).toBe(200)

    const deleted = await app.request(`/api/v1/auth/tokens/${createdBody.id}`, {
      method: 'DELETE',
      headers: { cookie },
    })
    expect(deleted.status).toBe(200)

    const meAfterDelete = await app.request('/api/v1/auth/me', {
      headers: { authorization: `Bearer ${createdBody.token}` },
    })
    expect(meAfterDelete.status).toBe(401)
    expect(created.headers.get('cache-control')).toBe('no-store')
    for (const authorization of [
      'Bearer',
      'bearer bad-token',
      'Bearer invalid extra',
      'Bearer ' + createdBody.token,
    ]) {
      expect(
        (await app.request('/api/v1/auth/me', { headers: { cookie, authorization } })).status,
      ).toBe(401)
    }
  })
})
