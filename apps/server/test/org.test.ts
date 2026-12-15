import { describe, expect, it } from 'bun:test'
import type { Hono } from 'hono'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { getCookieValue, makeTestApp, postJson } from './helpers'

/** 注册并登录一个用户，返回 Cookie 头 */
async function signupAndLogin(app: Hono, email: string): Promise<string> {
  const password = 'password123'
  await postJson(app, '/api/v1/auth/register', {
    email,
    password,
    displayName: email.split('@')[0],
  })
  const login = await postJson(app, '/api/v1/auth/login', { email, password })
  const cookie = getCookieValue(login, 'allin_session')
  if (!cookie) throw new Error('登录未返回会话 Cookie')
  return `allin_session=${cookie}`
}

describe('组织与成员', () => {
  it('注册 → 建组织 → 加成员 → 改角色 → 移除 全流程', async () => {
    const { app, db } = makeTestApp()
    patchPlatformSettings(db, { registrationEnabled: true })

    const ownerCookie = await signupAndLogin(app, 'owner@example.com')
    const artistCookie = await signupAndLogin(app, 'artist@example.com')

    // 建组织
    const created = await postJson(
      app,
      '/api/v1/orgs',
      { slug: 'allinmc', name: 'AllinMC' },
      { cookie: ownerCookie },
    )
    expect(created.status).toBe(201)

    // 我是 owner，orgs 列表里有这个组织
    const list = await app.request('/api/v1/orgs', { headers: { cookie: ownerCookie } })
    expect(list.status).toBe(200)
    const listBody = (await list.json()) as { items: { slug: string; role: string }[] }
    expect(listBody.items[0]?.slug).toBe('allinmc')
    expect(listBody.items[0]?.role).toBe('owner')

    // 加成员
    const added = await postJson(
      app,
      '/api/v1/orgs/allinmc/members',
      { email: 'artist@example.com', role: 'artist' },
      { cookie: ownerCookie },
    )
    expect(added.status).toBe(201)

    // 成员列表两条
    const members = await app.request('/api/v1/orgs/allinmc/members', {
      headers: { cookie: artistCookie },
    })
    expect(members.status).toBe(200)
    const membersBody = (await members.json()) as {
      items: { userId: string; email: string; role: string }[]
    }
    expect(membersBody.items.length).toBe(2)
    const artist = membersBody.items.find((m) => m.email === 'artist@example.com')
    expect(artist?.role).toBe('artist')

    // 改角色
    const patched = await app.request(`/api/v1/orgs/allinmc/members/${artist!.userId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: ownerCookie },
      body: JSON.stringify({ role: 'reviewer' }),
    })
    expect(patched.status).toBe(200)

    // 移除成员
    const removed = await app.request(`/api/v1/orgs/allinmc/members/${artist!.userId}`, {
      method: 'DELETE',
      headers: { cookie: ownerCookie },
    })
    expect(removed.status).toBe(200)

    // 被移除后再访问组织 → 404
    const after = await app.request('/api/v1/orgs/allinmc', { headers: { cookie: artistCookie } })
    expect(after.status).toBe(404)
  })

  it('artist 无权添加成员（403 FORBIDDEN）', async () => {
    const { app, db } = makeTestApp()
    patchPlatformSettings(db, { registrationEnabled: true })

    const ownerCookie = await signupAndLogin(app, 'owner@example.com')
    const artistCookie = await signupAndLogin(app, 'artist@example.com')

    await postJson(
      app,
      '/api/v1/orgs',
      { slug: 'allinmc', name: 'AllinMC' },
      { cookie: ownerCookie },
    )
    await postJson(
      app,
      '/api/v1/orgs/allinmc/members',
      { email: 'artist@example.com', role: 'artist' },
      { cookie: ownerCookie },
    )

    const forbidden = await postJson(
      app,
      '/api/v1/orgs/allinmc/members',
      { email: 'artist@example.com', role: 'artist' },
      { cookie: artistCookie },
    )
    expect(forbidden.status).toBe(403)
    const body = (await forbidden.json()) as { error: { code: string } }
    expect(body.error.code).toBe('FORBIDDEN')
  })

  it('非成员访问组织返回 404', async () => {
    const { app, db } = makeTestApp()
    patchPlatformSettings(db, { registrationEnabled: true })

    const ownerCookie = await signupAndLogin(app, 'owner@example.com')
    const outsiderCookie = await signupAndLogin(app, 'outsider@example.com')

    await postJson(
      app,
      '/api/v1/orgs',
      { slug: 'allinmc', name: 'AllinMC' },
      { cookie: ownerCookie },
    )

    const res = await app.request('/api/v1/orgs/allinmc', { headers: { cookie: outsiderCookie } })
    expect(res.status).toBe(404)
  })
})
