import { expect, it } from 'bun:test'
import { rmSync } from 'node:fs'
import { makeTestApp, postJson, signupAndLogin, getCookieValue } from './helpers'
import { countAdmins } from '../src/application/admin/bootstrap'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { migrate } from '../src/infrastructure/db/migrate'

const root = '/api/v1/admin'
const first = () => ({
  email: 'platform@example.com',
  password: crypto.randomUUID(),
  displayName: '平台管理员',
})
async function fixture() {
  const { app, sqlite, db, storageRoot } = makeTestApp()
  const creds = first()
  await postJson(app, root + '/bootstrap', creds)
  const result = await postJson(app, root + '/login', creds)
  const cookie = 'admin_session=' + getCookieValue(result, 'admin_session')
  const request = (
    path: string,
    method = 'GET',
    body?: unknown,
    headers: Record<string, string> = {},
  ) =>
    app.request(root + path, {
      method,
      headers: { cookie, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  return {
    app,
    db,
    sqlite,
    cookie,
    request,
    creds,
    close() {
      sqlite.close()
      rmSync(storageRoot, { recursive: true, force: true })
    },
  }
}

it('首次引导并发只能创建一个管理员，状态不泄露账户', async () => {
  const { app, db, sqlite, storageRoot } = makeTestApp()
  try {
    const a = first()
    const made = await Promise.all(
      [a, { ...first(), email: 'other@example.com' }].map((body) =>
        postJson(app, root + '/bootstrap', body),
      ),
    )
    expect(made.map((r) => r.status).sort()).toEqual([201, 409])
    expect(countAdmins(db)).toBe(1)
    expect(await (await app.request(root + '/session')).json()).toEqual({
      admin: null,
      needsBootstrap: false,
    })
  } finally {
    sqlite.close()
    rmSync(storageRoot, { recursive: true, force: true })
  }
})

it('管理会话独立，禁止跨站写入、凭据混用和退出后复用', async () => {
  const f = await fixture()
  try {
    patchPlatformSettings(f.db, { registrationEnabled: true })
    const cookie = await signupAndLogin(f.app, 'owner@example.com')
    await postJson(f.app, '/api/v1/orgs', { slug: 'space', name: '空间' }, { cookie })
    for (const path of [
      '/orgs',
      '/orgs/space',
      '/orgs/space/members',
      '/settings',
      '/audit-logs',
      '/admin-users',
    ]) {
      expect((await f.request(path, 'GET', undefined, { cookie })).status).toBe(401)
      expect(
        (
          await f.request(path, 'GET', undefined, {
            authorization: 'Bearer ' + crypto.randomUUID(),
          })
        ).status,
      ).toBe(401)
    }
    expect(
      (
        await f.request(
          '/settings',
          'PATCH',
          { registrationEnabled: false },
          { origin: 'https://example.org' },
        )
      ).status,
    ).toBe(403)
    expect(
      (await f.request('/settings', 'PATCH', { registrationEnabled: false }, { cookie })).status,
    ).toBe(401)
    const list = await f.request('/admin-users')
    expect(list.headers.get('cache-control')).toContain('no-store')
    const text = await list.text()
    expect(text).toContain('平台管理员')
    for (const value of ['passwordHash', f.creds.password, f.creds.email, f.cookie])
      expect(text).not.toContain(value)
    expect((await f.request('/logout', 'POST')).status).toBe(200)
    expect((await f.request('/orgs')).status).toBe(401)
  } finally {
    f.close()
  }
})

it('管理员跨组织调整成员角色，权限即时生效，保留最后一名所有者', async () => {
  const f = await fixture()
  try {
    patchPlatformSettings(f.db, { registrationEnabled: true })
    const owner = await signupAndLogin(f.app, 'owner@example.com')
    const person = await signupAndLogin(f.app, 'member@example.com')
    const view = async (slug: string) =>
      f.app.request('/api/v1/orgs/' + slug, { headers: { cookie: person } })
    for (const slug of ['blue', 'gold']) {
      expect(
        (await f.request('/orgs', 'POST', { name: slug, slug, ownerEmail: 'owner@example.com' }))
          .status,
      ).toBe(201)
      expect(
        (
          await f.request('/orgs/' + slug + '/members', 'POST', {
            email: 'member@example.com',
            role: 'artist',
          })
        ).status,
      ).toBe(201)
    }
    const members = (await (await f.request('/orgs/blue/members')).json()) as {
      items: { userId: string; role: string }[]
    }
    const user = members.items.find((i) => i.role === 'artist')!.userId
    const lead = members.items.find((i) => i.role === 'owner')!.userId
    const path = '/orgs/blue/members/'
    expect((await f.request(path + lead, 'DELETE')).status).toBe(409)
    expect((await f.request(path + lead, 'PATCH', { role: 'artist' })).status).toBe(409)
    expect(
      (
        await f.app.request('/api/v1' + path + lead, {
          method: 'DELETE',
          headers: { cookie: owner },
        })
      ).status,
    ).toBe(409)
    expect((await f.request(path + user, 'PATCH', { role: 'platform' })).status).toBe(422)
    expect((await f.request(path + user, 'PATCH', { role: 'reviewer' })).status).toBe(200)
    expect(await (await view('blue')).json()).toMatchObject({ role: 'reviewer' })
    expect(await (await view('gold')).json()).toMatchObject({ role: 'artist' })
    expect((await f.request(path + user, 'DELETE')).status).toBe(200)
    expect((await view('blue')).status).toBe(404)
    expect((await view('gold')).status).toBe(200)
    const audit = await f.request('/audit-logs?org=blue&result=failure')
    expect(await audit.json()).toMatchObject({ total: 3 })
  } finally {
    f.close()
  }
})

it('平台默认值只影响新组织，单组织零限额与不限严格区分并审计变更', async () => {
  const f = await fixture()
  try {
    await f.request('/settings', 'PATCH', { registrationEnabled: true, defaultQuotaObjectSize: 42 })
    const cookie = await signupAndLogin(f.app, 'artist@example.com')
    await postJson(f.app, '/api/v1/orgs', { slug: 'one', name: '首个组织' }, { cookie })
    await f.request('/settings', 'PATCH', {
      defaultQuotaObjectSize: 9,
      defaultQuotaStorage: 25,
      registrationEnabled: false,
    })
    expect((await postJson(f.app, '/api/v1/auth/register', first())).status).toBe(403)
    expect(await (await f.request('/orgs/one')).json()).toMatchObject({
      org: { quotaObjectSize: 42, quotaStorage: null },
    })
    await f.request('/orgs', 'POST', {
      name: '新组织',
      slug: 'two',
      ownerEmail: 'artist@example.com',
    })
    const path = '/orgs/one'
    for (const quotaStorage of [-1, 1.5, '', false, Number.MAX_SAFE_INTEGER + 1]) {
      expect((await f.request(path, 'PATCH', { quotaStorage })).status).toBe(422)
    }
    expect((await f.request(path, 'PATCH', { quotaStorage: 0, name: '更名' })).status).toBe(200)
    const info = async () =>
      (await f.app.request('/api/v1/orgs/one', { headers: { cookie } })).json()
    expect(await info()).toMatchObject({
      org: { name: '更名', quotaStorage: 0, quotaObjectSize: 42 },
    })
    await f.request(path, 'PATCH', { quotaObjectSize: null, quotaStorage: null })
    expect(await info()).toMatchObject({ org: { quotaStorage: null, quotaObjectSize: null } })
    expect(await (await f.request('/orgs/two')).json()).toMatchObject({
      org: { quotaObjectSize: 9, quotaStorage: 25 },
    })
    const audit = await f.request(
      '/audit-logs?org=one&action=admin.org.update&result=success&limit=1',
    )
    expect(await audit.json()).toMatchObject({
      total: 2,
      items: [{ action: 'admin.org.update', result: 'success' }],
    })
    const all = await (await f.request('/audit-logs')).text()
    for (const v of [f.creds.email, f.creds.password, 'artist@example.com', f.cookie])
      expect(all).not.toContain(v)
    expect((await f.request('/audit-logs?limit=-1')).status).toBe(422)
    migrate(f.sqlite)
  } finally {
    f.close()
  }
})

it('组织管理员不能提升为所有者，跨组织成员标识不能用于本组织', async () => {
  const f = await fixture()
  try {
    patchPlatformSettings(f.db, { registrationEnabled: true })
    const owner = await signupAndLogin(f.app, 'lead@example.com')
    const cookie = await signupAndLogin(f.app, 'manager@example.com')
    for (const slug of ['space', 'other']) {
      await postJson(f.app, '/api/v1/orgs', { slug, name: slug }, { cookie: owner })
    }
    const path = '/orgs/space/members'
    const added = await f.request(path, 'POST', { email: 'manager@example.com', role: 'admin' })
    const { userId } = (await added.json()) as { userId: string }
    const resp = await f.app.request('/api/v1' + path + '/' + userId, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'owner' }),
    })
    expect(resp.status).toBe(403)
    expect((await f.request('/orgs/other/members/' + userId, 'DELETE')).status).toBe(404)
    expect((await f.request(path + '/' + userId, 'PATCH', { role: 'owner' })).status).toBe(200)
    expect((await f.request(path + '/' + userId, 'DELETE')).status).toBe(200)
    const matches = await f.request('/users/search', 'POST', { query: 'manager@example.com' })
    expect(matches.status).toBe(200)
    const text = await matches.text()
    expect(text).toContain(userId)
    expect(text).not.toContain('manager@example.com')
    expect(
      (
        await f.request(
          '/settings',
          'PATCH',
          { registrationEnabled: false },
          { 'X-Admin-Id': userId },
        )
      ).status,
    ).toBe(401)
    f.sqlite.run("UPDATE admin_sessions SET expires_at='2000-01-01T00:00:00.000Z'")
    expect((await f.request('/orgs')).status).toBe(401)
  } finally {
    f.close()
  }
})

it('管理端限制即时约束用户实际上传，恢复不限后可上传并计入用量', async () => {
  const f = await fixture()
  try {
    patchPlatformSettings(f.db, { registrationEnabled: true })
    const cookie = await signupAndLogin(f.app, 'owner@example.com')
    await postJson(f.app, '/api/v1/orgs', { slug: 'space', name: '示例' }, { cookie })
    await postJson(f.app, '/api/v1/orgs/space/repos', { slug: 'repo', name: '仓库' }, { cookie })
    const data = new TextEncoder().encode('sample')
    const digest = new Bun.CryptoHasher('sha256').update(data).digest('hex')
    const upload = () =>
      f.app.request('/api/v1/orgs/space/repos/repo/objects/' + digest, {
        method: 'PUT',
        headers: { cookie },
        body: data,
      })
    for (const patch of [{ quotaObjectSize: 1 }, { quotaObjectSize: null, quotaStorage: 0 }]) {
      expect((await f.request('/orgs/space', 'PATCH', patch)).status).toBe(200)
      const denied = await upload()
      expect(denied.status).toBe(403)
      expect(await denied.json()).toMatchObject({ error: { code: 'QUOTA_EXCEEDED' } })
    }
    const info = async () => (await f.request('/orgs/space')).json()
    expect(await info()).toMatchObject({ org: { usage: { storageUsed: 0 } } })
    await f.request('/orgs/space', 'PATCH', { quotaStorage: null })
    expect((await upload()).ok).toBe(true)
    expect(await info()).toMatchObject({
      org: { usage: { storageUsed: data.length, objectCount: 1 } },
    })
  } finally {
    f.close()
  }
})

it('历史审计记录可迁移，查询按时间、操作者、对象和分页筛选并隐藏路径', async () => {
  const f = await fixture()
  try {
    const { sqlite } = f
    sqlite.exec(
      "DROP TABLE audit_logs; CREATE TABLE audit_logs (id TEXT PRIMARY KEY, org_id TEXT, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT, created_at TEXT NOT NULL); INSERT INTO audit_logs VALUES ('old',null,'anonymous','lock.create','private/source.file','2000-01-01T00:00:00.000Z')",
    )
    migrate(sqlite)
    migrate(sqlite)
    const before = await f.request('/audit-logs?until=2001-01-01T00:00:00.000Z')
    expect(await before.json()).toMatchObject({
      total: 1,
      items: [{ target: null, result: 'success' }],
    })
    for (const value of [true, false])
      await f.request('/settings', 'PATCH', { registrationEnabled: value })
    const url =
      '/audit-logs?from=2001-01-01T00:00:00.000Z&actor=' +
      encodeURIComponent('平台管理员') +
      '&target=settings&limit=1'
    const first = (await (await f.request(url)).json()) as {
      total: number
      items: Array<{ id: string }>
    }
    const next = (await (await f.request(url + '&offset=1')).json()) as typeof first
    expect(first.total).toBe(2)
    expect(next.total).toBe(2)
    expect(await (await f.request(url + '&offset=200')).json()).toMatchObject({
      total: 2,
      items: [],
    })
    expect(first.items[0]?.id).not.toBe(next.items[0]?.id)
  } finally {
    f.close()
  }
})

it('审计写入失败时撤销组织设置变更，不产生部分更新', async () => {
  const f = await fixture()
  try {
    f.app.onError((_err, c) => c.json({ error: 'failed' }, 500))
    f.sqlite.exec(
      "CREATE TRIGGER abort_log BEFORE INSERT ON audit_logs WHEN NEW.action='admin.settings.update' BEGIN SELECT RAISE(ABORT,'test'); END;",
    )
    const failed = await f.request('/settings', 'PATCH', {
      registrationEnabled: true,
      defaultQuotaStorage: 1234,
    })
    expect(failed.status).toBe(500)
    expect(await (await f.request('/settings')).json()).toMatchObject({
      registrationEnabled: false,
      defaultQuotaStorage: null,
    })
  } finally {
    f.close()
  }
})
