import { expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import { makeTestApp, postJson, signupAndLogin } from './helpers'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { selectTextures } from '../src/domain/release/recipe'
import { orgs } from '../src/infrastructure/db/schema'
import { getObjectRecord } from '../src/application/object/object'

const path = '/api/v1/orgs/studio/repos/portraits'
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
const key = 'assets/game/textures/spirit/bear.png'
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const version = { version: '1.2.3', revision: 1 }

async function setup() {
  const ctx = makeTestApp()
  const { app, db } = ctx
  patchPlatformSettings(db, { registrationEnabled: true })
  const owner = await signupAndLogin(app, 'lead@example.com')
  const artist = await signupAndLogin(app, 'art@example.com')
  await postJson(app, '/api/v1/orgs', { slug: 'studio', name: 'Studio' }, { cookie: owner })
  await postJson(
    app,
    '/api/v1/orgs/studio/members',
    { email: 'art@example.com', role: 'artist' },
    { cookie: owner },
  )
  for (const slug of ['portraits', 'second'])
    await postJson(app, '/api/v1/orgs/studio/repos', { slug, name: slug }, { cookie: owner })
  async function submit(name: string, data: Buffer, revision: number) {
    const sha256 = sha(data)
    const res = await app.request(path + '/objects/' + sha256, {
      method: 'PUT',
      headers: { cookie: artist },
      body: Uint8Array.from(data),
    })
    expect(res.status).toBe(200)
    const response = await postJson(
      app,
      path + '/submissions',
      { title: name, baseRevision: revision, changes: [{ path: name, sha256, action: 'add' }] },
      { cookie: artist },
    )
    const { submission } = (await response.json()) as { submission: { id: string } }
    const prefix = path + '/submissions/' + submission.id
    expect(
      (await postJson(app, prefix + '/reviews', { verdict: 'approve' }, { cookie: owner })).status,
    ).toBe(200)
    expect((await postJson(app, prefix + '/merge', {}, { cookie: owner })).status).toBe(200)
  }
  const release = (input: typeof version, cookie = owner) =>
    postJson(app, path + '/releases', input, { cookie })
  return { ...ctx, owner, artist, submit, release }
}
it('发行固定快照、原稿排除、历史可读、内容可复现，版本不可覆盖', async () => {
  const { submit, release, app, owner, artist, sqlite } = await setup()
  expect((await release(version)).status).toBe(404)
  await submit(key, png, 0)
  await submit('sources/asset.bbmodel', Buffer.from('source'), 1)
  expect((await release({ ...version, version: 'latest' })).status).toBe(422)
  expect((await release(version, artist)).status).toBe(403)
  const responses = await Promise.all([release(version), release(version)])
  expect(responses.map((r) => r.status).sort()).toEqual([201, 409])
  const { release: item } = (await responses.find((r) => r.status === 201)!.json()) as {
    release: { downloadPath: string; sha256: string; files: number }
  }
  expect(item.files).toBe(1)
  expect((await release({ ...version, revision: 2 })).status).toBe(409)
  const other = await release({ version: '1.3.0', revision: 2 })
  expect(((await other.json()) as { release: { sha256: string } }).release.sha256).toBe(item.sha256)
  const download = await app.request(item.downloadPath, { headers: { cookie: owner } })
  const data = new Uint8Array(await download.arrayBuffer())
  expect(sha(data)).toBe(item.sha256)
  const archive = unzipSync(data)
  expect(Object.keys(archive).sort()).toEqual(['META-INF/allin-assets.json', key])
  expect(sha(archive[key]!)).toBe(sha(png))
  expect(
    JSON.parse(new TextDecoder().decode(archive['META-INF/allin-assets.json']!)).files[0].sha256,
  ).toBe(sha(png))
  expect(
    sqlite.query("select * from audit_logs where action='release.publish'").all(),
  ).toHaveLength(2)
  sqlite.close()
})
it('只读令牌只可下载所属仓库的发行文件，可撤销并按期失效', async () => {
  const { app, submit, release, owner, artist, sqlite } = await setup()
  await submit(key, png, 0)
  const { release: item } = (await (await release(version)).json()) as {
    release: { downloadPath: string }
  }
  const tokens = path + '/build-tokens'
  const body = { name: 'CI', days: 1 }
  expect((await postJson(app, tokens, body, { cookie: artist })).status).toBe(403)
  expect((await postJson(app, tokens, { ...body, days: 0 }, { cookie: owner })).status).toBe(422)
  expect((await app.request(item.downloadPath)).status).toBe(401)
  const create = async () =>
    (await (await postJson(app, tokens, body, { cookie: owner })).json()) as {
      token: string
      id: string
    }
  const first = await create()
  const auth = (token: string) => ({ authorization: 'Bearer ' + token })
  const headers = auth(first.token)
  async function usage() {
    const res = await app.request(tokens, { headers: { cookie: owner } })
    return (
      (await res.json()) as { items: { lastUsedAt: string | null; lastVersion: string | null }[] }
    ).items[0]!
  }
  expect((await usage()).lastUsedAt).toBeNull()
  expect((await app.request(item.downloadPath + '.sha1', { headers })).status).toBe(404)
  expect((await app.request(item.downloadPath, { headers, method: 'HEAD' })).status).toBe(200)
  expect((await usage()).lastUsedAt).toBeNull()
  expect((await app.request(item.downloadPath, { headers })).status).toBe(200)
  expect((await usage()).lastUsedAt).toBeTruthy()
  expect((await usage()).lastVersion).toBe('1.2.3')
  expect((await postJson(app, tokens, body, { ...headers, cookie: owner })).status).toBe(401)
  expect(
    (await app.request(path + '/tree', { headers: { ...headers, cookie: owner } })).status,
  ).toBe(401)
  expect(
    (
      await app.request(item.downloadPath.replace('/repos/portraits/', '/repos/second/'), {
        headers,
      })
    ).status,
  ).toBe(404)
  expect(
    (await app.request(item.downloadPath.replace('/orgs/studio/', '/orgs/other/'), { headers }))
      .status,
  ).toBe(404)
  expect((await app.request(path + '/tree', { headers })).status).toBe(401)
  expect((await app.request(path + '/objects/' + sha(png), { headers })).status).toBe(401)
  expect((await postJson(app, path + '/releases', version, headers)).status).toBe(401)
  expect(
    (await (await app.request(tokens, { headers: { cookie: owner } })).text()).includes(
      first.token,
    ),
  ).toBe(false)
  expect(
    (await app.request(tokens + '/' + first.id, { method: 'DELETE', headers: { cookie: owner } }))
      .status,
  ).toBe(200)
  expect((await app.request(item.downloadPath, { headers })).status).toBe(404)
  const second = await create()
  sqlite.exec("UPDATE build_tokens SET expires_at='2000-01-01T00:00:00.000Z'")
  expect((await app.request(item.downloadPath, { headers: auth(second.token) })).status).toBe(404)
  sqlite.close()
})
it('对象缺失、文件损坏、归档超额都不能登记发行版本', async () => {
  const { submit, release, sqlite, storage, db } = await setup()
  await submit(key, png, 0)
  db.update(orgs).set({ quotaStorage: png.length }).run()
  expect((await release(version)).status).toBe(403)
  db.update(orgs).set({ quotaStorage: null }).run()
  const row = getObjectRecord(db, db.select().from(orgs).get()!.id, sha(png))!
  await storage.put(row.storage, new Uint8Array(png.length))
  expect((await release(version)).status).toBe(422)
  await storage.delete(row.storage)
  expect((await release(version)).status).toBe(422)
  expect(sqlite.query('select * from releases').all()).toHaveLength(0)
  sqlite.close()
})
it('贴图配方拒绝越界、未知格式、空快照、孤立元数据和超大内容', () => {
  const entry = { path: key, sha256: sha(png), size: png.length }
  for (const path of [
    'draft/only.png',
    key + '.mcmeta',
    key + '/../a.png',
    key + '.zip',
    'assets/game/textures/UPPER.png',
  ])
    expect(() => selectTextures([{ ...entry, path }])).toThrow()
  expect(() => selectTextures([{ ...entry, size: 33 * 1024 * 1024 }])).toThrow()
})

it('通用规则按来源目录映射、排除原稿、保存规则与清单，旧包仍可下载', async () => {
  const { app, owner, submit, release, sqlite } = await setup()
  await submit(key, png, 0)
  await release(version)
  await submit('art/角色/guard.bbmodel', Buffer.from('{"elements":[]}'), 1)
  await submit('art/skip/demo.png', png, 2)
  await submit('sound/arrow.ogg', Buffer.from('OggS'), 3)
  const rules = [
    { from: 'art', to: 'models', include: ['**/*'], exclude: ['skip/**'] },
    { from: 'sound', to: 'sfx', include: ['*.ogg'], exclude: [] },
  ]
  const payload = { revision: 4, version: '2.0.0', rules }
  const publish = (body: unknown) => postJson(app, path + '/releases', body, { cookie: owner })
  const result = await publish(payload)
  expect(result.status).toBe(201)
  const { release: info } = await result.json()
  expect(info.recipe).toBe('resource-bundle-v1')
  expect(info.rules).toEqual(rules)
  const response = await app.request(info.downloadPath, { headers: { cookie: owner } })
  const zip = unzipSync(await response.bytes())
  expect(Object.keys(zip).sort()).toEqual([
    'META-INF/allin-assets.json',
    'models/角色/guard.bbmodel',
    'sfx/arrow.ogg',
  ])
  const manifest = JSON.parse(new TextDecoder().decode(zip['META-INF/allin-assets.json']))
  expect(manifest.files[0].path).toBe('models/角色/guard.bbmodel')
  expect(manifest.files[1].sha256).toBe(sha(Buffer.from('OggS')))
  const same = await publish({ ...payload, version: '2.0.1', rules: [...rules].reverse() })
  expect((await same.json()).release.sha256).toBe(info.sha256)
  const items = (
    await (await app.request(path + '/releases', { headers: { cookie: owner } })).json()
  ).items
  expect(items.find((r: { version: string }) => r.version === '2.0.0').rules).toEqual(rules)
  expect(items.find((r: { version: string }) => r.version === '1.2.3').recipe).toBe(
    'minecraft-textures-v1',
  )
  for (const bad of [
    [],
    [...rules, ...rules],
    [{ ...rules[0], to: '../bad' }],
    [{ ...rules[0], from: 'missing' }],
    [{ ...rules[1], to: 'META-INF/services' }],
  ]) {
    expect((await publish({ ...payload, version: '3.0.0', rules: bad })).status).toBe(422)
  }
  sqlite.close()
})

it('通用包流式读取遇到源文件损坏时停止发行并允许原版本重试', async () => {
  const { app, owner, submit, storage, db, sqlite } = await setup()
  await submit('raw/custom.bin', png, 0)
  const row = getObjectRecord(db, db.select().from(orgs).get()!.id, sha(png))!
  const publish = () =>
    postJson(
      app,
      path + '/releases',
      { ...version, rules: [{ from: 'raw', to: 'runtime', include: ['**'] }] },
      { cookie: owner },
    )
  await storage.put(row.storage, new Uint8Array(png.length))
  expect((await publish()).status).toBe(422)
  expect(sqlite.query('SELECT count(*) AS n FROM releases').get()).toEqual({ n: 0 })
  await storage.put(row.storage, png)
  expect((await publish()).status).toBe(201)
  sqlite.close()
})
