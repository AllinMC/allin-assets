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
