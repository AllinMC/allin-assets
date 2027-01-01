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
