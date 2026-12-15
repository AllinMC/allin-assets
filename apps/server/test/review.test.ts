import { describe, expect, it } from 'bun:test'
import type { Hono } from 'hono'
import { createHash } from 'node:crypto'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { auditLogs } from '../src/infrastructure/db/schema'
import { makeTestApp, postJson, signupAndLogin } from './helpers'

function sha256(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text)
}

interface SubmissionBody {
  submission: { id: string; status: string }
}

interface ReviewBody {
  review: { id: string; verdict: string; comment?: string; reviewerId: string }
  submission: { id: string; status: string }
}

async function setup() {
  const ctx = makeTestApp()
  patchPlatformSettings(ctx.db, { registrationEnabled: true })
  const owner = await signupAndLogin(ctx.app, 'owner@example.com')
  const reviewer = await signupAndLogin(ctx.app, 'reviewer@example.com')
  const artist = await signupAndLogin(ctx.app, 'artist@example.com')
  await postJson(ctx.app, '/api/v1/orgs', { slug: 'studio', name: 'Studio' }, { cookie: owner })
  await postJson(
    ctx.app,
    '/api/v1/orgs/studio/members',
    { email: 'reviewer@example.com', role: 'reviewer' },
    { cookie: owner },
  )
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
  return { ...ctx, owner, reviewer, artist }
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

function submit(app: Hono, cookie: string, body: unknown) {
  return postJson(app, '/api/v1/orgs/studio/repos/props/submissions', body, { cookie })
}

function review(app: Hono, cookie: string, submissionId: string, body: unknown) {
  return postJson(
    app,
    `/api/v1/orgs/studio/repos/props/submissions/${submissionId}/reviews`,
    body,
    { cookie },
  )
}

function merge(app: Hono, cookie: string, submissionId: string) {
  return app.request(`/api/v1/orgs/studio/repos/props/submissions/${submissionId}/merge`, {
    method: 'POST',
    headers: { cookie },
  })
}

describe('审批流', () => {
  it('approve → approved → merge；已评审 / 已合并再评审 → 409；审计记录写入', async () => {
    const { app, db, owner, reviewer } = await setup()
    const file = await upload(app, reviewer, 'wood v1')

    const created = await submit(app, reviewer, {
      title: 'r1',
      baseRevision: 0,
      changes: [{ path: 'wood.png', action: 'add', sha256: file.sha256 }],
    })
    const id = ((await created.json()) as SubmissionBody).submission.id

    // reviewer 通过
    let res = await review(app, reviewer, id, { verdict: 'approve', comment: 'LGTM' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as ReviewBody
    expect(body.review.verdict).toBe('approve')
    expect(body.review.comment).toBe('LGTM')
    expect(body.submission.status).toBe('approved')

    // 详情里能看到评审记录
    res = await app.request(`/api/v1/orgs/studio/repos/props/submissions/${id}`, {
      headers: { cookie: owner },
    })
    const detail = (await res.json()) as {
      submission: { status: string }
      changes: unknown[]
      reviews: { verdict: string; comment?: string }[]
    }
    expect(detail.submission.status).toBe('approved')
    expect(detail.changes.length).toBe(1)
    expect(detail.reviews.length).toBe(1)
    expect(detail.reviews[0]?.verdict).toBe('approve')

    // 已评审（approved）再评审 → 409
    res = await review(app, reviewer, id, { verdict: 'reject' })
    expect(res.status).toBe(409)

    // 合并成功
    res = await merge(app, owner, id)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { revision: { number: number } }).revision.number).toBe(1)

    // 已合并再评审 → 409
    res = await review(app, reviewer, id, { verdict: 'approve' })
    expect(res.status).toBe(409)

    // 审计：提交 / 通过 / 合并
    const actions = db
      .select()
      .from(auditLogs)
      .all()
      .map((row) => row.action)
    expect(actions).toContain('submission.create')
    expect(actions).toContain('submission.approve')
    expect(actions).toContain('submission.merge')
  })

  it('reject → rejected → 不能合并、不能再次评审；修改后重新提交可合并', async () => {
    const { app, db, owner, reviewer } = await setup()
    const v1 = await upload(app, reviewer, 'v1-content')
    const v2 = await upload(app, reviewer, 'v2-content')

    let res = await submit(app, reviewer, {
      title: 'first try',
      baseRevision: 0,
      changes: [{ path: 'a.txt', action: 'add', sha256: v1.sha256 }],
    })
    const id1 = ((await res.json()) as SubmissionBody).submission.id

    // 拒绝
    res = await review(app, reviewer, id1, { verdict: 'reject', comment: '需要调整' })
    expect(res.status).toBe(200)
    const rejected = (await res.json()) as ReviewBody
    expect(rejected.submission.status).toBe('rejected')

    // rejected 不能合并
    res = await merge(app, owner, id1)
    expect(res.status).toBe(409)

    // rejected 不能再次评审
    res = await review(app, reviewer, id1, { verdict: 'approve' })
    expect(res.status).toBe(409)

    // 作者修改后重新提交（新审批单）
    res = await submit(app, reviewer, {
      title: 'second try',
      baseRevision: 0,
      changes: [{ path: 'a.txt', action: 'add', sha256: v2.sha256 }],
    })
    expect(res.status).toBe(201)
    const id2 = ((await res.json()) as SubmissionBody).submission.id
    res = await review(app, reviewer, id2, { verdict: 'approve' })
    expect(res.status).toBe(200)
    res = await merge(app, owner, id2)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { revision: { number: number } }).revision.number).toBe(1)

    const actions = db
      .select()
      .from(auditLogs)
      .all()
      .map((row) => row.action)
    expect(actions).toContain('submission.reject')
  })

  it('权限与校验：artist 无评审权 403；非法 body 422；不存在 404；未登录 401；非成员 404', async () => {
    const { app, owner, reviewer, artist } = await setup()
    const file = await upload(app, artist, 'asset')
    let res = await submit(app, artist, {
      title: 's',
      baseRevision: 0,
      changes: [{ path: 'a.txt', action: 'add', sha256: file.sha256 }],
    })
    const id = ((await res.json()) as SubmissionBody).submission.id

    // artist 无 submission.review → 403
    res = await review(app, artist, id, { verdict: 'approve' })
    expect(res.status).toBe(403)

    // 非法 verdict → 422
    res = await review(app, reviewer, id, { verdict: 'maybe' })
    expect(res.status).toBe(422)

    // 不存在的审批单 → 404
    res = await review(app, reviewer, 'NOPE', { verdict: 'approve' })
    expect(res.status).toBe(404)

    // 未登录 → 401
    res = await app.request(`/api/v1/orgs/studio/repos/props/submissions/${id}/reviews`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ verdict: 'approve' }),
    })
    expect(res.status).toBe(401)

    // 非成员 → 404
    const outsider = await signupAndLogin(app, 'outsider@example.com')
    res = await review(app, outsider, id, { verdict: 'approve' })
    expect(res.status).toBe(404)

    // owner 也有 submission.review：可以评审
    res = await review(app, owner, id, { verdict: 'approve' })
    expect(res.status).toBe(200)
  })
})
