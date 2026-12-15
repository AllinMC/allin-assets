import type { Hono } from 'hono'
import { createApp } from '../src/interfaces/http/app'
import { createDb } from '../src/infrastructure/db/client'
import { migrate } from '../src/infrastructure/db/migrate'

/** 构造内存数据库 + 测试应用 */
export function makeTestApp() {
  const { sqlite, db } = createDb(':memory:')
  migrate(sqlite)
  const app = createApp(db)
  return { app, db, sqlite }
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
