import { describe, expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { objects, orgs } from '../src/infrastructure/db/schema'
import { makeTestApp, postJson, signupAndLogin } from './helpers'

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text)
}

interface BatchBody {
  objects: {
    sha256: string
    size: number
    actions: { upload?: { href: string }; download?: { href: string } }
    error?: { code: string; message: string }
  }[]
}

async function setupRepo() {
  const ctx = makeTestApp()
  patchPlatformSettings(ctx.db, { registrationEnabled: true })
  const owner = await signupAndLogin(ctx.app, 'owner@example.com')
  await postJson(ctx.app, '/api/v1/orgs', { slug: 'studio', name: 'Studio' }, { cookie: owner })
  await postJson(
    ctx.app,
    '/api/v1/orgs/studio/repos',
    { slug: 'props', name: 'Props' },
    { cookie: owner },
  )
  const org = ctx.db.select().from(orgs).where(eq(orgs.slug, 'studio')).get()!
  return { ...ctx, owner, org }
}

function objectHref(sha: string, org = 'studio', repo = 'props'): string {
  return `/api/v1/orgs/${org}/repos/${repo}/objects/${sha}`
}

function batchRequest(
  app: Parameters<typeof postJson>[0],
  cookie: string,
  operation: 'upload' | 'download',
  refs: { sha256: string; size: number }[],
) {
  return postJson(
    app,
    '/api/v1/orgs/studio/repos/props/objects/batch',
    { operation, objects: refs },
    { cookie },
  )
}

describe('对象上传 / 下载 / 去重', () => {
  it('batch 协商 → PUT 上传 → GET 下载（含 Range）→ 同内容去重', async () => {
    const { app, db, owner, org } = await setupRepo()
    const data = bytes('hello allin assets')
    const sha = sha256(data)

    // batch upload → 返回上传地址
    let res = await batchRequest(app, owner, 'upload', [{ sha256: sha, size: data.length }])
    expect(res.status).toBe(200)
    let body = (await res.json()) as BatchBody
    expect(body.objects[0]?.actions.upload?.href).toBe(objectHref(sha))

    // PUT 上传
    res = await app.request(objectHref(sha), {
      method: 'PUT',
      headers: { cookie: owner, 'content-type': 'application/octet-stream' },
      body: data,
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ object: { sha256: sha, size: data.length } })

    // 对象行与存储键：按组织隔离 + sha256 前缀分目录
    const rows = db.select().from(objects).all()
    expect(rows.length).toBe(1)
    expect(rows[0]?.orgId).toBe(org.id)
    expect(rows[0]?.storage).toBe(
      `orgs/${org.id}/objects/${sha.slice(0, 2)}/${sha.slice(2, 4)}/${sha}`,
    )

    // 再协商：已有对象不再给上传地址（去重）
    res = await batchRequest(app, owner, 'upload', [{ sha256: sha, size: data.length }])
    body = (await res.json()) as BatchBody
    expect(body.objects[0]?.actions).toEqual({})

    // 下载（全量）
    res = await app.request(objectHref(sha), { headers: { cookie: owner } })
    expect(res.status).toBe(200)
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('content-length')).toBe(String(data.length))
    expect(res.headers.get('etag')).toBe(`"${sha}"`)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(data)

    // Range：bytes=2-5（闭区间）
    res = await app.request(objectHref(sha), { headers: { cookie: owner, range: 'bytes=2-5' } })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe(`bytes 2-5/${data.length}`)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(data.slice(2, 6))

    // Range：后缀 bytes=-4（最后 4 字节）
    res = await app.request(objectHref(sha), { headers: { cookie: owner, range: 'bytes=-4' } })
    expect(res.status).toBe(206)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(data.slice(data.length - 4))

    // Range：越界 → 416
    res = await app.request(objectHref(sha), {
      headers: { cookie: owner, range: `bytes=${data.length}-` },
    })
    expect(res.status).toBe(416)
    expect(res.headers.get('content-range')).toBe(`bytes */${data.length}`)

    // batch download：存在 → 下载地址；不存在 → error NOT_FOUND
    res = await batchRequest(app, owner, 'download', [
      { sha256: sha, size: data.length },
      { sha256: 'b'.repeat(64), size: 1 },
    ])
    body = (await res.json()) as BatchBody
    expect(body.objects[0]?.actions.download?.href).toBe(objectHref(sha))
    expect(body.objects[1]?.error?.code).toBe('NOT_FOUND')
    expect(body.objects[1]?.actions).toEqual({})
  })

  it('sha256 不匹配 → 422 且不落库；已存在对象不会被错误内容覆盖', async () => {
    const { app, db, owner } = await setupRepo()
    const wrong = bytes('some content')
    const wrongSha = 'a'.repeat(64)

    let res = await app.request(objectHref(wrongSha), {
      method: 'PUT',
      headers: { cookie: owner },
      body: wrong,
    })
    expect(res.status).toBe(422)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('VALIDATION_FAILED')
    expect(db.select().from(objects).all().length).toBe(0)

    // 正常上传后，再用错误内容 PUT 同一 sha：按去重直接成功，但内容不变
    const good = bytes('good content')
    const goodSha = sha256(good)
    res = await app.request(objectHref(goodSha), {
      method: 'PUT',
      headers: { cookie: owner },
      body: good,
    })
    expect(res.status).toBe(200)

    res = await app.request(objectHref(goodSha), {
      method: 'PUT',
      headers: { cookie: owner },
      body: wrong,
    })
    expect(res.status).toBe(200)

    res = await app.request(objectHref(goodSha), { headers: { cookie: owner } })
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(good)

    // 非法 sha 参数 → 422
    res = await app.request('/api/v1/orgs/studio/repos/props/objects/not-a-sha', {
      method: 'PUT',
      headers: { cookie: owner },
      body: good,
    })
    expect(res.status).toBe(422)
  })
})

describe('组织配额', () => {
  it('超过单对象大小上限 → 403 QUOTA_EXCEEDED', async () => {
    const { app, db, owner, org } = await setupRepo()
    db.update(orgs).set({ quotaObjectSize: 5 }).where(eq(orgs.id, org.id)).run()

    const big = bytes('123456') // 6 字节 > 5
    const bigSha = sha256(big)

    let res = await batchRequest(app, owner, 'upload', [{ sha256: bigSha, size: big.length }])
    expect(res.status).toBe(403)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('QUOTA_EXCEEDED')

    // 绕过 batch 直接 PUT 也会被拒
    res = await app.request(objectHref(bigSha), {
      method: 'PUT',
      headers: { cookie: owner },
      body: big,
    })
    expect(res.status).toBe(403)
    expect(db.select().from(objects).all().length).toBe(0)
  })

  it('超过容量空间上限 → 403 QUOTA_EXCEEDED；同内容去重不重复计费', async () => {
    const { app, db, owner, org } = await setupRepo()
    db.update(orgs)
      .set({ quotaObjectSize: null, quotaStorage: 10 })
      .where(eq(orgs.id, org.id))
      .run()

    const first = bytes('12345678') // 8 字节
    const firstSha = sha256(first)
    let res = await app.request(objectHref(firstSha), {
      method: 'PUT',
      headers: { cookie: owner },
      body: first,
    })
    expect(res.status).toBe(200)

    // 8 + 5 = 13 > 10
    const second = bytes('abcde')
    const secondSha = sha256(second)
    res = await batchRequest(app, owner, 'upload', [{ sha256: secondSha, size: second.length }])
    expect(res.status).toBe(403)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('QUOTA_EXCEEDED')

    res = await app.request(objectHref(secondSha), {
      method: 'PUT',
      headers: { cookie: owner },
      body: second,
    })
    expect(res.status).toBe(403)
    expect(db.select().from(objects).all().length).toBe(1)

    // 已存在对象再次协商上传：走「已有对象」跳过配额校验（去重）
    res = await batchRequest(app, owner, 'upload', [{ sha256: firstSha, size: first.length }])
    expect(res.status).toBe(200)
    expect(((await res.json()) as BatchBody).objects[0]?.actions).toEqual({})

    // 取消配额（null = 不限）后可以继续上传
    db.update(orgs).set({ quotaStorage: null }).where(eq(orgs.id, org.id)).run()
    res = await app.request(objectHref(secondSha), {
      method: 'PUT',
      headers: { cookie: owner },
      body: second,
    })
    expect(res.status).toBe(200)
    expect(db.select().from(objects).all().length).toBe(2)
  })

  it('组织详情返回已用容量与对象数量', async () => {
    const { app, owner } = await setupRepo()
    let res = await app.request('/api/v1/orgs/studio', { headers: { cookie: owner } })
    expect(res.status).toBe(200)
    let body = (await res.json()) as { usage: { storageUsed: number; objectCount: number } }
    expect(body.usage).toEqual({ storageUsed: 0, objectCount: 0 })

    const data = bytes('usage stats')
    res = await app.request(objectHref(sha256(data)), {
      method: 'PUT',
      headers: { cookie: owner },
      body: data,
    })
    expect(res.status).toBe(200)

    res = await app.request('/api/v1/orgs/studio', { headers: { cookie: owner } })
    body = (await res.json()) as { usage: { storageUsed: number; objectCount: number } }
    expect(body.usage).toEqual({ storageUsed: data.length, objectCount: 1 })
  })
})

describe('权限与跨租户隔离', () => {
  it('artist 可读写；未登录 401；跨租户 404 且对象按组织隔离', async () => {
    const { app, owner } = await setupRepo()
    const artist = await signupAndLogin(app, 'artist@example.com')
    await postJson(
      app,
      '/api/v1/orgs/studio/members',
      { email: 'artist@example.com', role: 'artist' },
      { cookie: owner },
    )

    const data = bytes('artist upload')
    const sha = sha256(data)
    const href = objectHref(sha)

    // artist 有 repo.write：可上传、可下载
    let res = await app.request(href, {
      method: 'PUT',
      headers: { cookie: artist },
      body: data,
    })
    expect(res.status).toBe(200)
    res = await app.request(href, { headers: { cookie: artist } })
    expect(res.status).toBe(200)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(data)

    // 未登录 → 401
    res = await app.request(href)
    expect(res.status).toBe(401)

    // 跨租户：另一个组织的人访问 studio 的对象 → 404
    const other = await signupAndLogin(app, 'other@example.com')
    await postJson(app, '/api/v1/orgs', { slug: 'other', name: 'Other' }, { cookie: other })
    await postJson(
      app,
      '/api/v1/orgs/other/repos',
      { slug: 'props', name: 'Props' },
      { cookie: other },
    )

    res = await app.request(href, { headers: { cookie: other } })
    expect(res.status).toBe(404)

    // 同一 sha256 在另一个组织里看不到（对象按 org 隔离），需自行上传
    res = await postJson(
      app,
      '/api/v1/orgs/other/repos/props/objects/batch',
      { operation: 'download', objects: [{ sha256: sha, size: data.length }] },
      { cookie: other },
    )
    expect(((await res.json()) as BatchBody).objects[0]?.error?.code).toBe('NOT_FOUND')

    res = await app.request(objectHref(sha, 'other'), {
      method: 'PUT',
      headers: { cookie: other },
      body: data,
    })
    expect(res.status).toBe(200)

    res = await app.request(objectHref(sha, 'other'), { headers: { cookie: other } })
    expect(res.status).toBe(200)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(data)
  })
})

it('上传期间收紧单对象上限时，最终登记必须按新限额拒绝并回收文件', async () => {
  const { app, org, db, owner, storage, sqlite } = await setupRepo()
  const put = storage.put.bind(storage)
  let written = ''
  storage.put = async (key, body) => {
    await put(key, body)
    written = key
    db.update(orgs).set({ quotaObjectSize: 1 }).where(eq(orgs.id, org.id)).run()
  }
  const body = bytes('example')
  const response = await app.request(objectHref(sha256(body)), {
    method: 'PUT',
    headers: { cookie: owner },
    body,
  })
  expect(response.status).toBe(403)
  expect(db.select().from(objects).all()).toHaveLength(0)
  expect(await storage.stat(written)).toBeNull()
  sqlite.close()
})
