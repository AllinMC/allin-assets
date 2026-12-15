import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Hono } from 'hono'
import { createApp } from '../src/interfaces/http/app'
import { createDb } from '../src/infrastructure/db/client'
import { migrate } from '../src/infrastructure/db/migrate'
import { LocalStorageDriver } from '../src/infrastructure/storage/local'

/** 构造内存数据库 + 临时本地存储 + 测试应用 */
export function makeTestApp() {
  const { sqlite, db } = createDb(':memory:')
  migrate(sqlite)
  const storageRoot = mkdtempSync(join(tmpdir(), 'allin-test-storage-'))
  const storage = new LocalStorageDriver(storageRoot)
  const app = createApp(db, { storage })
  return { app, db, sqlite, storage, storageRoot }
}

/** 发 JSON 请求（可选 cookie） */
export function postJson(
  app: Hono,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

/** 从响应里取出某个 Set-Cookie 的值 */
export function getCookieValue(res: Response, name: string): string | null {
  const list =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie') ?? '']
  for (const item of list) {
    const pair = item.split(';')[0] ?? ''
    const index = pair.indexOf('=')
    if (index > 0 && pair.slice(0, index) === name) return pair.slice(index + 1)
  }
  return null
}

/** 注册并登录一个用户，返回 Cookie 头 */
export async function signupAndLogin(
  app: Hono,
  email: string,
  password = 'password123',
): Promise<string> {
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
