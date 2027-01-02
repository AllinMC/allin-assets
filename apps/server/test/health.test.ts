import { createApp } from '../src/interfaces/http/app'
import { join } from 'node:path'

import { describe, expect, it } from 'bun:test'
import { makeTestApp } from './helpers'

describe('健康检查', () => {
  it('GET /health 应返回 200 且 status 为 ok', async () => {
    const { app } = makeTestApp()
    const res = await app.request('/health')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { status: string }
    expect(body.status).toBe('ok')
  })
})

it('工作台深链与静态资源同源，错误 API、私有文件和缺失脚本仍返回 404', async () => {
  const { storage, db, storageRoot, sqlite } = makeTestApp()
  const webRoot = join(storageRoot, 'dist')
  await Bun.write(join(webRoot, 'index.html'), '<title>AllinAssets</title>')
  await Bun.write(join(webRoot, 'assets', 'app-abc.js'), 'void 0')
  await Bun.write(join(webRoot, '.env'), 'private')
  const app = createApp(db, { storage, webRoot })
  const get = (path: string) => app.request(path, { headers: { accept: 'text/html' } })
  expect(await (await get('/group/project/assets?view=review')).text()).toContain('AllinAssets')
  expect((await get('/assets/app-abc.js')).headers.get('cache-control')).toContain('immutable')
  for (const path of [
    '/.env',
    '/api/v1/nonexistent',
    '/admin',
    '/assets/missing.js',
    '/assets/%2e%2e%2f.env',
  ])
    expect((await get(path)).status).toBe(404)
  expect((await get('/api/v1/auth/me')).status).toBe(401)
  sqlite.close()
})

it('管理端独立入口与静态文件，不允许读取私有文件或回落到用户端', async () => {
  const { db, sqlite, storageRoot, storage } = makeTestApp()
  const adminRoot = join(storageRoot, 'admin')
  await Bun.write(join(adminRoot, 'index.html'), '<title>Control</title>')
  await Bun.write(join(adminRoot, 'assets', 'panel.js'), 'void 0')
  await Bun.write(join(adminRoot, '.env'), 'private')
  const app = createApp(db, { storage, webRoot: storageRoot, adminRoot })
  expect((await app.request('/admin')).status).toBe(302)
  expect(await (await app.request('/admin/')).text()).toContain('Control')
  expect((await app.request('/admin/assets/panel.js')).status).toBe(200)
  for (const p of [
    '/admin/.env',
    '/admin/assets/missing.js',
    '/admin/other',
    '/admin/assets/%2e%2e%2f.env',
  ]) {
    expect((await app.request(p)).status).toBe(404)
  }
  sqlite.close()
})
