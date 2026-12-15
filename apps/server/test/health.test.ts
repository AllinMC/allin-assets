import { describe, expect, it } from 'bun:test'
import { createApp } from '../src/app'

describe('健康检查', () => {
  it('GET /health 应返回 200 且 status 为 ok', async () => {
    const res = await createApp().request('/health')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { status: string }
    expect(body.status).toBe('ok')
  })
})
