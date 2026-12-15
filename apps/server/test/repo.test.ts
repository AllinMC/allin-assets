import { describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
import { getRepoBySlug } from '../src/application/repo/repo'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { newId } from '../src/infrastructure/ids'
import { orgs, repos, revisions, treeEntries } from '../src/infrastructure/db/schema'
import { makeTestApp, postJson, signupAndLogin } from './helpers'

interface RepoBody {
  repo: { id: string; orgId: string; slug: string; name: string; latestRevision: number }
}

interface TreeBody {
  revision: number
  entries: { path: string; kind: string; sha256: string; size: number }[]
}

async function setupOrg() {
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
  return { ...ctx, owner, artist }
}

describe('资产仓库', () => {
  it('创建仓库、列表、详情与权限（artist 不能建库；跨租户 404）', async () => {
    const { app, owner, artist } = await setupOrg()

    // artist 缺 repo.create → 403
    const denied = await postJson(
      app,
      '/api/v1/orgs/studio/repos',
      { slug: 'props', name: 'Props' },
      { cookie: artist },
    )
    expect(denied.status).toBe(403)
    expect(((await denied.json()) as { error: { code: string } }).error.code).toBe('FORBIDDEN')

    // owner 创建仓库 → 201，latestRevision = 0
    const created = await postJson(
      app,
      '/api/v1/orgs/studio/repos',
      { slug: 'props', name: 'Props' },
      { cookie: owner },
    )
    expect(created.status).toBe(201)
    const createdBody = (await created.json()) as RepoBody
    expect(createdBody.repo.slug).toBe('props')
    expect(createdBody.repo.name).toBe('Props')
    expect(createdBody.repo.latestRevision).toBe(0)

    // slug 冲突 → 409
    const duplicate = await postJson(
      app,
      '/api/v1/orgs/studio/repos',
      { slug: 'props', name: 'Another' },
      { cookie: owner },
    )
    expect(duplicate.status).toBe(409)

    // 列表：artist 也能看（repo.read）
    const list = await app.request('/api/v1/orgs/studio/repos', {
      headers: { cookie: artist },
    })
    expect(list.status).toBe(200)
    const listBody = (await list.json()) as { items: RepoBody['repo'][] }
    expect(listBody.items.length).toBe(1)
    expect(listBody.items[0]?.slug).toBe('props')

    // 详情
    const detail = await app.request('/api/v1/orgs/studio/repos/props', {
      headers: { cookie: artist },
    })
    expect(detail.status).toBe(200)
    expect(((await detail.json()) as RepoBody).repo.latestRevision).toBe(0)

    // 未登录 → 401
    const anon = await app.request('/api/v1/orgs/studio/repos')
    expect(anon.status).toBe(401)

    // 跨租户：非成员一律 404
    const outsider = await signupAndLogin(app, 'outsider@example.com')
    const crossList = await app.request('/api/v1/orgs/studio/repos', {
      headers: { cookie: outsider },
    })
    expect(crossList.status).toBe(404)
    const crossCreate = await postJson(
      app,
      '/api/v1/orgs/studio/repos',
      { slug: 'hack', name: 'Hack' },
      { cookie: outsider },
    )
    expect(crossCreate.status).toBe(404)
  })

  it('路径树：空仓库、按修订读取与 path 过滤', async () => {
    const { app, db, owner } = await setupOrg()
    await postJson(
      app,
      '/api/v1/orgs/studio/repos',
      { slug: 'props', name: 'Props' },
      { cookie: owner },
    )

    // 空仓库：修订 0 + 空树
    const emptyTree = await app.request('/api/v1/orgs/studio/repos/props/tree', {
      headers: { cookie: owner },
    })
    expect(emptyTree.status).toBe(200)
    expect(await emptyTree.json()).toEqual({ revision: 0, entries: [] })

    // 直接写入一条修订与路径树（M4 才会由 merge 生成）
    const org = db.select().from(orgs).where(eq(orgs.slug, 'studio')).get()!
    const repo = getRepoBySlug(db, org.id, 'props')!
    const revisionId = newId()
    db.insert(revisions)
      .values({
        id: revisionId,
        repoId: repo.id,
        number: 1,
        message: 'r1',
        authorId: newId(),
        createdAt: new Date().toISOString(),
      })
      .run()
    db.insert(treeEntries)
      .values([
        { revisionId, path: 'textures/wood.png', kind: 'file', sha256: 'a'.repeat(64), size: 10 },
        {
          revisionId,
          path: 'models/chair.bbmodel',
          kind: 'file',
          sha256: 'b'.repeat(64),
          size: 20,
        },
        { revisionId, path: 'readme.txt', kind: 'file', sha256: 'c'.repeat(64), size: 5 },
      ])
      .run()
    db.update(repos).set({ nextRevision: 2 }).where(eq(repos.id, repo.id)).run()

    // 最新修订（默认 rev）
    const latest = await app.request('/api/v1/orgs/studio/repos/props/tree', {
      headers: { cookie: owner },
    })
    expect(latest.status).toBe(200)
    const latestBody = (await latest.json()) as TreeBody
    expect(latestBody.revision).toBe(1)
    expect(latestBody.entries.map((entry) => entry.path)).toEqual([
      'models/chair.bbmodel',
      'readme.txt',
      'textures/wood.png',
    ])

    // path 过滤：目录名 / 目录前缀 / 单文件 / 不存在
    const byDir = await app.request('/api/v1/orgs/studio/repos/props/tree?path=textures', {
      headers: { cookie: owner },
    })
    expect(((await byDir.json()) as TreeBody).entries.map((entry) => entry.path)).toEqual([
      'textures/wood.png',
    ])

    const byPrefix = await app.request('/api/v1/orgs/studio/repos/props/tree?path=models/', {
      headers: { cookie: owner },
    })
    expect(((await byPrefix.json()) as TreeBody).entries.map((entry) => entry.path)).toEqual([
      'models/chair.bbmodel',
    ])

    const byFile = await app.request('/api/v1/orgs/studio/repos/props/tree?path=readme.txt', {
      headers: { cookie: owner },
    })
    expect(((await byFile.json()) as TreeBody).entries.length).toBe(1)

    const none = await app.request('/api/v1/orgs/studio/repos/props/tree?path=nope', {
      headers: { cookie: owner },
    })
    expect(((await none.json()) as TreeBody).entries).toEqual([])

    // 指定修订：存在 / 不存在 / 非法
    const rev1 = await app.request('/api/v1/orgs/studio/repos/props/tree?rev=1', {
      headers: { cookie: owner },
    })
    expect(((await rev1.json()) as TreeBody).revision).toBe(1)

    const missingRev = await app.request('/api/v1/orgs/studio/repos/props/tree?rev=9', {
      headers: { cookie: owner },
    })
    expect(missingRev.status).toBe(404)

    const badRev = await app.request('/api/v1/orgs/studio/repos/props/tree?rev=abc', {
      headers: { cookie: owner },
    })
    expect(badRev.status).toBe(422)
  })
})
