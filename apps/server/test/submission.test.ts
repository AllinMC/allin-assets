import { describe, expect, it } from 'bun:test'
import type { Hono } from 'hono'
import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { revisions, submissions } from '../src/infrastructure/db/schema'
import { makeTestApp, postJson, signupAndLogin } from './helpers'

function sha256(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text)
}

interface SubmissionBody {
  submission: {
    id: string
    status: string
    title: string
    baseRevision: number
    description?: string
  }
}

interface RevisionBody {
  revision: { id: string; number: number; message: string; authorId: string }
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

/** 直接通过对象 PUT 上传并返回 sha256 / size */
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

function submit(app: Hono, cookie: string, body: unknown) {
  return postJson(app, '/api/v1/orgs/studio/repos/props/submissions', body, { cookie })
}

function merge(app: Hono, cookie: string, submissionId: string) {
  return app.request(`/api/v1/orgs/studio/repos/props/submissions/${submissionId}/merge`, {
    method: 'POST',
    headers: { cookie },
  })
}

/** 模拟 M5 的 review：直接把审批单标为 approved */
function approve(db: ReturnType<typeof makeTestApp>['db'], submissionId: string) {
  db.update(submissions).set({ status: 'approved' }).where(eq(submissions.id, submissionId)).run()
}

describe('提交与修订', () => {
  it('两次提交生成 r1 / r2，tree / log / show / diff 可查；未通过的审批单不能合并', async () => {
    const { app, db, owner } = await setup()
    const wood = await upload(app, owner, 'wood v1')
    const readme = await upload(app, owner, 'readme v1')

    // 第一次提交（baseRevision = 0）
    const created1 = await submit(app, owner, {
      title: 'r1 初始资源',
      description: '首个版本',
      baseRevision: 0,
      changes: [
        { path: 'textures/wood.png', action: 'add', sha256: wood.sha256 },
        { path: 'readme.txt', action: 'add', sha256: readme.sha256 },
      ],
    })
    expect(created1.status).toBe(201)
    const submission1 = (await created1.json()) as SubmissionBody
    expect(submission1.submission.status).toBe('in_review')
    expect(submission1.submission.baseRevision).toBe(0)
    const id1 = submission1.submission.id

    // 详情含变更列表
    const detail = await app.request(`/api/v1/orgs/studio/repos/props/submissions/${id1}`, {
      headers: { cookie: owner },
    })
    expect(detail.status).toBe(200)
    const detailBody = (await detail.json()) as {
      submission: { id: string }
      changes: { path: string; action: string; sha256?: string }[]
    }
    expect(detailBody.submission.id).toBe(id1)
    expect(detailBody.changes.length).toBe(2)
    expect(detailBody.changes[0]).toMatchObject({
      path: 'readme.txt',
      action: 'add',
      sha256: readme.sha256,
    })

    // 列表按状态过滤
    const listInReview = await app.request(
      '/api/v1/orgs/studio/repos/props/submissions?status=in_review',
      { headers: { cookie: owner } },
    )
    expect(listInReview.status).toBe(200)
    expect(
      ((await listInReview.json()) as { items: { id: string }[] }).items.some(
        (item) => item.id === id1,
      ),
    ).toBe(true)

    // 未通过（in_review）不能合并 → 409
    let res = await merge(app, owner, id1)
    expect(res.status).toBe(409)

    // 通过后合并 → r1
    approve(db, id1)
    res = await merge(app, owner, id1)
    expect(res.status).toBe(200)
    let merged = (await res.json()) as RevisionBody & SubmissionBody
    expect(merged.revision.number).toBe(1)
    expect(merged.revision.message).toBe('r1 初始资源')
    expect(merged.submission.status).toBe('merged')

    // 再次合并 → 409
    res = await merge(app, owner, id1)
    expect(res.status).toBe(409)

    // 仓库详情 latestRevision = 1
    res = await app.request('/api/v1/orgs/studio/repos/props', { headers: { cookie: owner } })
    expect(((await res.json()) as { repo: { latestRevision: number } }).repo.latestRevision).toBe(1)

    // 路径树（默认最新修订）
    res = await app.request('/api/v1/orgs/studio/repos/props/tree', { headers: { cookie: owner } })
    expect(res.status).toBe(200)
    const tree1 = (await res.json()) as {
      revision: number
      entries: { path: string; sha256: string; size: number }[]
    }
    expect(tree1.revision).toBe(1)
    expect(tree1.entries.map((entry) => entry.path)).toEqual(['readme.txt', 'textures/wood.png'])
    expect(tree1.entries[1]?.sha256).toBe(wood.sha256)

    // log：修订历史
    res = await app.request('/api/v1/orgs/studio/repos/props/commits', {
      headers: { cookie: owner },
    })
    expect(res.status).toBe(200)
    const log1 = (await res.json()) as { items: { number: number; message: string }[] }
    expect(log1.items.length).toBe(1)
    expect(log1.items[0]?.number).toBe(1)
    expect(log1.items[0]?.message).toBe('r1 初始资源')

    // show：单个修订
    res = await app.request('/api/v1/orgs/studio/repos/props/commits/1', {
      headers: { cookie: owner },
    })
    expect(res.status).toBe(200)
    expect(((await res.json()) as RevisionBody).revision.number).toBe(1)

    // diff：默认 0 → 1
    res = await app.request('/api/v1/orgs/studio/repos/props/diff', { headers: { cookie: owner } })
    expect(res.status).toBe(200)
    const diff1 = (await res.json()) as {
      from: number
      to: number
      entries: { path: string; action: string; before: unknown; after: { sha256: string } | null }[]
    }
    expect(diff1.from).toBe(0)
    expect(diff1.to).toBe(1)
    expect(diff1.entries.map((entry) => entry.action)).toEqual(['add', 'add'])
    expect(diff1.entries[0]?.before).toBeNull()

    // 第二次提交（baseRevision = 1）：改 / 增 / 删
    const wood2 = await upload(app, owner, 'wood v2')
    const extra = await upload(app, owner, 'extra v1')
    const created2 = await submit(app, owner, {
      title: 'r2 调整资源',
      baseRevision: 1,
      changes: [
        { path: 'textures/wood.png', action: 'modify', sha256: wood2.sha256 },
        { path: 'textures/extra.png', action: 'add', sha256: extra.sha256 },
        { path: 'readme.txt', action: 'delete' },
      ],
    })
    expect(created2.status).toBe(201)
    const id2 = ((await created2.json()) as SubmissionBody).submission.id
    approve(db, id2)
    res = await merge(app, owner, id2)
    expect(res.status).toBe(200)
    merged = (await res.json()) as RevisionBody & SubmissionBody
    expect(merged.revision.number).toBe(2)

    // r2 的树：wood 更新、extra 新增、readme 删除
    res = await app.request('/api/v1/orgs/studio/repos/props/tree', { headers: { cookie: owner } })
    const tree2 = (await res.json()) as {
      revision: number
      entries: { path: string; sha256: string }[]
    }
    expect(tree2.revision).toBe(2)
    expect(tree2.entries.map((entry) => entry.path)).toEqual([
      'textures/extra.png',
      'textures/wood.png',
    ])
    expect(tree2.entries[1]?.sha256).toBe(wood2.sha256)

    // log 倒序 + limit
    res = await app.request('/api/v1/orgs/studio/repos/props/commits', {
      headers: { cookie: owner },
    })
    const log2 = (await res.json()) as { items: { number: number }[] }
    expect(log2.items.map((item) => item.number)).toEqual([2, 1])

    res = await app.request('/api/v1/orgs/studio/repos/props/commits?limit=1', {
      headers: { cookie: owner },
    })
    expect(
      ((await res.json()) as { items: { number: number }[] }).items.map((i) => i.number),
    ).toEqual([2])

    // diff 1 → 2
    res = await app.request('/api/v1/orgs/studio/repos/props/diff?from=1&to=2', {
      headers: { cookie: owner },
    })
    const diff12 = (await res.json()) as {
      entries: {
        path: string
        action: string
        before: { sha256: string } | null
        after: { sha256: string } | null
      }[]
    }
    expect(diff12.entries.map((entry) => [entry.path, entry.action])).toEqual([
      ['readme.txt', 'delete'],
      ['textures/extra.png', 'add'],
      ['textures/wood.png', 'modify'],
    ])
    expect(diff12.entries[2]?.before?.sha256).toBe(wood.sha256)
    expect(diff12.entries[2]?.after?.sha256).toBe(wood2.sha256)

    // 无效修订：diff 不存在 → 404；show 非法修订号 → 422
    res = await app.request('/api/v1/orgs/studio/repos/props/diff?from=0&to=9', {
      headers: { cookie: owner },
    })
    expect(res.status).toBe(404)
    res = await app.request('/api/v1/orgs/studio/repos/props/commits/abc', {
      headers: { cookie: owner },
    })
    expect(res.status).toBe(422)
  })

  it('校验与冲突：非法路径 / 重复路径 / 缺对象 / 路径状态冲突 / 过期基线', async () => {
    const { app, db, owner } = await setup()
    const fileA = await upload(app, owner, 'file a')
    const fileB = await upload(app, owner, 'file b')

    // baseRevision 超过最新 → 409
    let res = await submit(app, owner, {
      title: 'bad base',
      baseRevision: 5,
      changes: [{ path: 'a.txt', action: 'add', sha256: fileA.sha256 }],
    })
    expect(res.status).toBe(409)

    // 非法路径 → 422
    for (const path of ['../x', '/abs', 'a//b', 'a/', 'a\\b']) {
      res = await submit(app, owner, {
        title: 'bad path',
        baseRevision: 0,
        changes: [{ path, action: 'add', sha256: fileA.sha256 }],
      })
      expect(res.status).toBe(422)
    }

    // 重复路径 → 422
    res = await submit(app, owner, {
      title: 'dup path',
      baseRevision: 0,
      changes: [
        { path: 'a.txt', action: 'add', sha256: fileA.sha256 },
        { path: 'a.txt', action: 'add', sha256: fileB.sha256 },
      ],
    })
    expect(res.status).toBe(422)

    // add 缺 sha256 → 422；对象不存在 → 422
    res = await submit(app, owner, {
      title: 'no sha',
      baseRevision: 0,
      changes: [{ path: 'a.txt', action: 'add' }],
    })
    expect(res.status).toBe(422)
    res = await submit(app, owner, {
      title: 'no object',
      baseRevision: 0,
      changes: [{ path: 'a.txt', action: 'add', sha256: 'f'.repeat(64) }],
    })
    expect(res.status).toBe(422)

    // 请求体缺字段 → 422
    res = await postJson(
      app,
      '/api/v1/orgs/studio/repos/props/submissions',
      { baseRevision: 0 },
      { cookie: owner },
    )
    expect(res.status).toBe(422)

    // 建立 r1（add a.txt + b.txt）
    res = await submit(app, owner, {
      title: 'r1',
      baseRevision: 0,
      changes: [
        { path: 'a.txt', action: 'add', sha256: fileA.sha256 },
        { path: 'b.txt', action: 'add', sha256: fileB.sha256 },
      ],
    })
    const id1 = ((await res.json()) as SubmissionBody).submission.id
    approve(db, id1)
    res = await merge(app, owner, id1)
    expect(res.status).toBe(200)

    // add 已存在路径 → 409；modify / delete 不存在路径 → 409
    res = await submit(app, owner, {
      title: 'add existing',
      baseRevision: 1,
      changes: [{ path: 'a.txt', action: 'add', sha256: fileA.sha256 }],
    })
    expect(res.status).toBe(409)
    res = await submit(app, owner, {
      title: 'modify missing',
      baseRevision: 1,
      changes: [{ path: 'nope.txt', action: 'modify', sha256: fileA.sha256 }],
    })
    expect(res.status).toBe(409)
    res = await submit(app, owner, {
      title: 'delete missing',
      baseRevision: 1,
      changes: [{ path: 'nope.txt', action: 'delete' }],
    })
    expect(res.status).toBe(409)

    // 过期基线：两份都基于 r1 的审批单，先合并一份后另一份合并 → 409
    res = await submit(app, owner, {
      title: 'r2-a',
      baseRevision: 1,
      changes: [{ path: 'c.txt', action: 'add', sha256: fileA.sha256 }],
    })
    const subA = ((await res.json()) as SubmissionBody).submission.id
    res = await submit(app, owner, {
      title: 'r2-b',
      baseRevision: 1,
      changes: [{ path: 'd.txt', action: 'add', sha256: fileB.sha256 }],
    })
    const subB = ((await res.json()) as SubmissionBody).submission.id
    approve(db, subA)
    approve(db, subB)
    res = await merge(app, owner, subA)
    expect(res.status).toBe(200)
    res = await merge(app, owner, subB)
    expect(res.status).toBe(409)
  })

  it('权限：artist 可提交但不可合并；非成员 / 未登录被拒', async () => {
    const { app, db, owner, artist } = await setup()
    const data = await upload(app, artist, 'artist asset')

    // artist 有 repo.write：可提交
    let res = await submit(app, artist, {
      title: 'artist submission',
      baseRevision: 0,
      changes: [{ path: 'asset.txt', action: 'add', sha256: data.sha256 }],
    })
    expect(res.status).toBe(201)
    const id = ((await res.json()) as SubmissionBody).submission.id

    // artist 无 submission.review：不能合并 → 403
    res = await merge(app, artist, id)
    expect(res.status).toBe(403)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('FORBIDDEN')

    // owner 合并成功
    approve(db, id)
    res = await merge(app, owner, id)
    expect(res.status).toBe(200)

    // 未登录 → 401
    res = await app.request('/api/v1/orgs/studio/repos/props/submissions')
    expect(res.status).toBe(401)

    // 非成员 → 404
    const outsider = await signupAndLogin(app, 'outsider@example.com')
    res = await app.request('/api/v1/orgs/studio/repos/props/submissions', {
      headers: { cookie: outsider },
    })
    expect(res.status).toBe(404)
  })

  it('并发合并：同一基线的两个审批单只有一份成功，修订号不重复', async () => {
    const { app, db, owner } = await setup()
    const fileA = await upload(app, owner, 'concurrent a')
    const fileB = await upload(app, owner, 'concurrent b')

    const createdA = await submit(app, owner, {
      title: 'concurrent A',
      baseRevision: 0,
      changes: [{ path: 'a.txt', action: 'add', sha256: fileA.sha256 }],
    })
    const createdB = await submit(app, owner, {
      title: 'concurrent B',
      baseRevision: 0,
      changes: [{ path: 'b.txt', action: 'add', sha256: fileB.sha256 }],
    })
    const idA = ((await createdA.json()) as SubmissionBody).submission.id
    const idB = ((await createdB.json()) as SubmissionBody).submission.id
    approve(db, idA)
    approve(db, idB)

    const results = await Promise.all([merge(app, owner, idA), merge(app, owner, idB)])
    const statuses = results.map((result) => result.status).sort()
    expect(statuses).toEqual([200, 409])

    const rows = db.select().from(revisions).all()
    expect(rows.length).toBe(1)
    expect(rows[0]?.number).toBe(1)

    // 后续基于最新修订的提交可以继续生成 r2
    const fileC = await upload(app, owner, 'concurrent c')
    const createdC = await submit(app, owner, {
      title: 'concurrent C',
      baseRevision: 1,
      changes: [{ path: 'c.txt', action: 'add', sha256: fileC.sha256 }],
    })
    const idC = ((await createdC.json()) as SubmissionBody).submission.id
    approve(db, idC)
    const r2 = await merge(app, owner, idC)
    expect(r2.status).toBe(200)
    expect(((await r2.json()) as RevisionBody).revision.number).toBe(2)
  })
})
