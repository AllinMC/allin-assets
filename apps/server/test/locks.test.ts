import { describe, expect, it } from 'bun:test'
import type { Hono } from 'hono'
import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { auditLogs, locks } from '../src/infrastructure/db/schema'
import { makeTestApp, postJson, signupAndLogin } from './helpers'

function sha256(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text)
}

interface LockBody {
  lock: { id: string; path: string; holderId: string; expiresAt: string }
}

async function setup() {
  const ctx = makeTestApp()
  patchPlatformSettings(ctx.db, { registrationEnabled: true })
  const owner = await signupAndLogin(ctx.app, 'owner@example.com')
  const artist = await signupAndLogin(ctx.app, 'artist@example.com')
  await postJson(ctx.app, '/api/v1/orgs', { slug: 'studio', name: 'Studio' }, { cookie: owner })
  await postJson(
    ctx.app,
    '/api/v1/orgs/studio/members',
    { email: 'artist@example.com', role: 'artist' },
    { cookie: owner },
  )
  await postJson(
    ctx.app,
    '/api/v1/orgs/studio/repos',
    { slug: 'props', name: 'Props' },
    { cookie: owner },
  )
  return { ...ctx, owner, artist }
}

async function upload(app: Hono, cookie: string, text: string) {
  const data = bytes(text)
  const sha = sha256(data)
  const res = await app.request(`/api/v1/orgs/studio/repos/props/objects/${sha}`, {
    method: 'PUT',
    headers: { cookie },
    body: data,
  })
  if (res.status !== 200) throw new Error(`上传失败：${res.status}`)
  return { sha256: sha, size: data.length }
}

function lock(app: Hono, cookie: string, path: string) {
  return postJson(app, '/api/v1/orgs/studio/repos/props/locks', { path }, { cookie })
}

function unlock(app: Hono, cookie: string, lockId: string) {
  return app.request(`/api/v1/orgs/studio/repos/props/locks/${lockId}`, {
    method: 'DELETE',
    headers: { cookie },
  })
}

describe('文件锁', () => {
  it('加锁 / 续期 / 他人冲突 / 列表 / 解锁 / 强制解锁 / 过期回收', async () => {
    const { app, db, owner, artist } = await setup()

    // owner 加锁 → 201
    let res = await lock(app, owner, 'textures/wood.png')
    expect(res.status).toBe(201)
    const lockBody = (await res.json()) as LockBody
    expect(lockBody.lock.path).toBe('textures/wood.png')
    const lockId = lockBody.lock.id

    // 列表里有这条锁
    res = await app.request('/api/v1/orgs/studio/repos/props/locks', {
      headers: { cookie: artist },
    })
    expect(res.status).toBe(200)
    expect(((await res.json()) as { items: { id: string }[] }).items.map((l) => l.id)).toEqual([
      lockId,
    ])

    // 他人加同一路径 → 409
    res = await lock(app, artist, 'textures/wood.png')
    expect(res.status).toBe(409)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('CONFLICT')

    // 自己再次加锁 → 200 续期（同一把锁）
    res = await lock(app, owner, 'textures/wood.png')
    expect(res.status).toBe(200)
    const refreshed = (await res.json()) as LockBody
    expect(refreshed.lock.id).toBe(lockId)

    // 非持有者 artist 解锁 → 403
    res = await unlock(app, artist, lockId)
    expect(res.status).toBe(403)

    // owner 解锁 → 200
    res = await unlock(app, owner, lockId)
    expect(res.status).toBe(200)
    res = await app.request('/api/v1/orgs/studio/repos/props/locks', {
      headers: { cookie: owner },
    })
    expect(((await res.json()) as { items: unknown[] }).items.length).toBe(0)

    // artist 加锁，owner 用 lock.force 强制解锁
    res = await lock(app, artist, 'models/chair.bbmodel')
    const artistLock = ((await res.json()) as LockBody).lock
    res = await unlock(app, owner, artistLock.id)
    expect(res.status).toBe(200)

    // 过期锁自动回收：过期后他人可重新加锁
    res = await lock(app, artist, 'expired.txt')
    const expiredLock = ((await res.json()) as LockBody).lock
    db.update(locks)
      .set({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
      .where(eq(locks.id, expiredLock.id))
      .run()

    res = await app.request('/api/v1/orgs/studio/repos/props/locks', {
      headers: { cookie: owner },
    })
    expect(((await res.json()) as { items: unknown[] }).items.length).toBe(0)

    res = await lock(app, owner, 'expired.txt')
    expect(res.status).toBe(201)

    // 非法路径 / 未登录 / 非成员 / 不存在的锁
    res = await lock(app, owner, '../evil')
    expect(res.status).toBe(422)
    res = await app.request('/api/v1/orgs/studio/repos/props/locks', { method: 'POST' })
    expect(res.status).toBe(401)
    const outsider = await signupAndLogin(app, 'outsider@example.com')
    res = await lock(app, outsider, 'a.txt')
    expect(res.status).toBe(404)
    res = await unlock(app, owner, 'NOPE')
    expect(res.status).toBe(404)

    // 审计：加锁 / 解锁
    const actions = db
      .select()
      .from(auditLogs)
      .all()
      .map((row) => row.action)
    expect(actions).toContain('lock.create')
    expect(actions).toContain('lock.delete')
  })

  it('他人持锁时禁止提交与合并；本人持锁不受影响', async () => {
    const { app, db, owner, artist } = await setup()
    const fileA = await upload(app, artist, 'locked path content')
    const fileB = await upload(app, artist, 'later content')

    // owner 锁住 a.txt
    let res = await lock(app, owner, 'a.txt')
    const aLock = ((await res.json()) as LockBody).lock

    // artist 提交修改 a.txt → 409（被 owner 锁）
    res = await postJson(
      app,
      '/api/v1/orgs/studio/repos/props/submissions',
      {
        title: 'artist blocked',
        baseRevision: 0,
        changes: [{ path: 'a.txt', action: 'add', sha256: fileA.sha256 }],
      },
      { cookie: artist },
    )
    expect(res.status).toBe(409)

    // owner 自己提交（持锁人 = 作者）→ 201
    res = await postJson(
      app,
      '/api/v1/orgs/studio/repos/props/submissions',
      {
        title: 'owner r1',
        baseRevision: 0,
        changes: [{ path: 'a.txt', action: 'add', sha256: fileA.sha256 }],
      },
      { cookie: owner },
    )
    expect(res.status).toBe(201)
    const ownerSub = ((await res.json()) as { submission: { id: string } }).submission.id
    // owner 通过（owner 有 submission.review）并合并（自己持锁 ok）
    res = await postJson(
      app,
      `/api/v1/orgs/studio/repos/props/submissions/${ownerSub}/reviews`,
      { verdict: 'approve' },
      { cookie: owner },
    )
    expect(res.status).toBe(200)
    res = await app.request(`/api/v1/orgs/studio/repos/props/submissions/${ownerSub}/merge`, {
      method: 'POST',
      headers: { cookie: owner },
    })
    expect(res.status).toBe(200)

    // 释放 a 的锁
    await unlock(app, owner, aLock.id)

    // artist 提交 b.txt（无锁）→ 201；随后 owner 锁住 b.txt；approve 后合并 → 409
    res = await postJson(
      app,
      '/api/v1/orgs/studio/repos/props/submissions',
      {
        title: 'artist r2',
        baseRevision: 1,
        changes: [{ path: 'b.txt', action: 'add', sha256: fileB.sha256 }],
      },
      { cookie: artist },
    )
    expect(res.status).toBe(201)
    const artistSub = ((await res.json()) as { submission: { id: string } }).submission.id

    res = await postJson(
      app,
      `/api/v1/orgs/studio/repos/props/submissions/${artistSub}/reviews`,
      { verdict: 'approve' },
      { cookie: owner },
    )
    expect(res.status).toBe(200)

    // owner 在合并前锁住 b.txt（他人持锁）
    res = await lock(app, owner, 'b.txt')
    expect(res.status).toBe(201)
    const bLock = ((await res.json()) as LockBody).lock

    res = await app.request(`/api/v1/orgs/studio/repos/props/submissions/${artistSub}/merge`, {
      method: 'POST',
      headers: { cookie: owner },
    })
    expect(res.status).toBe(409)

    // 释放 b 的锁 → 合并成功
    await unlock(app, owner, bLock.id)
    res = await app.request(`/api/v1/orgs/studio/repos/props/submissions/${artistSub}/merge`, {
      method: 'POST',
      headers: { cookie: owner },
    })
    expect(res.status).toBe(200)
    expect(((await res.json()) as { revision: { number: number } }).revision.number).toBe(2)

    // 过期锁不影响提交
    const fileC = await upload(app, artist, 'expiring lock content')
    res = await lock(app, owner, 'c.txt')
    const cLock = ((await res.json()) as LockBody).lock
    db.update(locks)
      .set({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
      .where(eq(locks.id, cLock.id))
      .run()
    res = await postJson(
      app,
      '/api/v1/orgs/studio/repos/props/submissions',
      {
        title: 'artist r3',
        baseRevision: 2,
        changes: [{ path: 'c.txt', action: 'add', sha256: fileC.sha256 }],
      },
      { cookie: artist },
    )
    expect(res.status).toBe(201)
  })
})
