import { expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import type { DraftManifest } from '@allin-assets/protocol'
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

it('服务端草稿按账号和仓库隔离，版本冲突不丢文件，旧附件不可再读', async () => {
  const { app, owner, artist, sqlite } = await setup()
  const endpoint = path + '/draft'
  const get = async (cookie: string) =>
    (await (await app.request(endpoint, { headers: { cookie } })).json()) as {
      key: string
      draft: null | { version: number; batches: { rows: { file: { blob: string } }[] }[] }
    }
  const original = await get(artist)
  expect(original.draft).toBeNull()
  const input = {
    key: original.key,
    version: 0,
    writeId: crypto.randomUUID(),
    activeBatchId: 'b',
    batches: [
      {
        id: 'b',
        name: '修改',
        createdAt: 1,
        title: '说明',
        rows: [
          {
            id: 'a',
            path: 'foo/rig.bbmodel',
            file: { name: 'rig.bbmodel', size: 3, type: 'application/json', lastModified: 1 },
            source: 'file',
          },
        ],
      },
    ],
  }
  const send = (cookie: string, manifest: unknown, bytes = 'abc') => {
    const meta = new Blob([JSON.stringify(manifest)])
    return app.request(endpoint, {
      method: 'PUT',
      headers: { cookie, 'X-Draft-Bytes': String(meta.size) },
      body: new Blob([meta, bytes]),
    })
  }
  expect((await send(owner, input)).status).toBe(422)
  expect((await send(artist, input, 'a')).status).toBe(422)
  expect((await send(artist, input)).status).toBe(200)
  expect((await send(artist, input)).status).toBe(200)
  expect((await send(artist, { ...input, writeId: crypto.randomUUID() })).status).toBe(409)
  const draft = (await get(artist)).draft!
  expect(draft.version).toBe(1)
  const id = draft.batches[0]!.rows[0]!.file.blob
  const url = endpoint + '/files/' + id
  expect(await (await app.request(url, { headers: { cookie: artist } })).text()).toBe('abc')
  expect((await get(owner)).draft).toBeNull()
  expect((await app.request(url, { headers: { cookie: owner } })).status).toBe(404)
  expect(
    (await app.request(url.replace('portraits', 'second'), { headers: { cookie: artist } })).status,
  ).toBe(404)
  expect((await app.request(url)).status).toBe(401)
  expect(
    (await send(owner, { ...input, key: (await get(owner)).key, batches: draft.batches }, ''))
      .status,
  ).toBe(422)
  expect((await send(artist, { ...draft, writeId: crypto.randomUUID() }, '')).status).toBe(200)
  const clear = {
    ...input,
    version: 2,
    activeBatchId: null,
    batches: [],
    writeId: crypto.randomUUID(),
  }
  expect((await send(artist, clear, '')).status).toBe(200)
  expect((await app.request(url, { headers: { cookie: artist } })).status).toBe(404)
  sqlite.exec('UPDATE orgs SET quota_storage=2')
  expect((await send(artist, { ...input, version: 3, writeId: crypto.randomUUID() })).status).toBe(
    403,
  )
  expect((await get(artist)).draft?.version).toBe(3)
  sqlite.close()
})
it('成品支持跨仓目录映射、权限与冲突检查、生成资源包、保留历史修订', async () => {
  const { app, artist, owner, sqlite, submit } = await setup()
  await submit(key, png, 0)
  const repo = '/api/v1/orgs/studio/repos/second'
  const ref = await postJson(
    app,
    repo + '/submissions',
    {
      title: '素材',
      baseRevision: 0,
      changes: [{ path: 'export/second.png', sha256: sha(png), action: 'add' }],
    },
    { cookie: artist },
  )
  const item =
    repo + '/submissions/' + ((await ref.json()) as { submission: { id: string } }).submission.id
  expect(
    (await postJson(app, item + '/reviews', { verdict: 'approve' }, { cookie: owner })).status,
  ).toBe(200)
  expect((await postJson(app, item + '/merge', {}, { cookie: owner })).status).toBe(200)
  const root = '/api/v1/orgs/studio/products'
  const first = {
    repo: 'portraits',
    revision: 1,
    from: 'assets',
    to: 'assets',
    include: ['**/*'],
    exclude: [],
  }
  const second = { ...first, repo: 'second', from: 'export', to: 'assets/game' }
  const spec = { name: '测试资源包', slug: 'game-pack', packFormat: 15, rules: [first, second] }
  const save = (cookie: string, revision: number, rules = spec.rules) =>
    app.request(root, {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ revision, spec: { ...spec, rules } }),
    })
  const endpoint = root + '/game-pack/versions'
  const archive = (cookie: string, revision = 1) =>
    postJson(app, endpoint, { version: '1.0.0', revision }, { cookie })
  expect((await save(artist, 0)).status).toBe(403)
  expect((await save(owner, 0, [first, first])).status).toBe(422)
  expect((await save(owner, 0, [{ ...first, to: '../invalid' }])).status).toBe(422)
  expect((await save(owner, 0, [{ ...first, revision: 2 }])).status).toBe(422)
  expect((await save(owner, 0)).status).toBe(200)
  expect((await save(owner, 0)).status).toBe(409)
  expect((await archive(artist)).status).toBe(403)
  expect((await archive(owner)).status).toBe(201)
  expect((await archive(owner)).status).toBe(409)
  expect((await save(owner, 1, [first])).status).toBe(200)
  const download = endpoint + '/1.0.0/download'
  expect((await app.request(download)).status).toBe(401)
  const res = await app.request(download, { headers: { cookie: artist } })
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()))
  expect(Object.keys(files).sort()).toEqual(['assets/game/second.png', key, 'pack.mcmeta'])
  expect(JSON.parse(new TextDecoder().decode(files['pack.mcmeta'])).pack.pack_format).toBe(15)
  expect(sha(files[key]!)).toBe(sha(png))
  sqlite.close()
})

it('按结构识别扩展名为 JSON 的 Blockbench 工程，按内容和修订隔离标记', async () => {
  const { app, submit, owner, sqlite } = await setup()
  const read = async (rev: number) => {
    const res = await app.request(path + '/tree?rev=' + rev, { headers: { cookie: owner } })
    return ((await res.json()) as { entries: { path: string; modelFormat?: string }[] }).entries
  }
  await submit(
    'scene.json',
    Buffer.from(JSON.stringify({ meta: { format_version: '4.10' }, elements: [], outliner: [] })),
    0,
  )
  await submit(
    'block.json',
    Buffer.from(JSON.stringify({ textures: {}, elements: [{ from: [0, 0, 0], to: [3, 4, 5] }] })),
    1,
  )
  await submit(
    'motion.json',
    Buffer.from(JSON.stringify({ format_version: '1.8.0', animations: {} })),
    2,
  )
  const current = await read(3)
  expect(current.filter((x) => x.modelFormat).map((x) => x.path)).toEqual(['scene.json'])
  expect((await read(1))[0]?.modelFormat).toBe('bbmodel')
  sqlite.close()
})

it('收紧配额后可逐步移除超限草稿，新增或替换仍受限', async () => {
  const { app, owner, sqlite, storage } = await setup()
  const endpoint = path + '/draft'
  const get = async () =>
    (await (await app.request(endpoint, { headers: { cookie: owner } })).json()) as {
      key: string
      draft: DraftManifest | null
    }
  const { key } = await get()
  const row = (id: string) => ({
    id,
    path: id,
    source: 'file',
    file: { name: id, size: 3, type: 'text/plain', lastModified: 0 },
  })
  const save = async (version: number, rows: unknown[], data = '') => {
    const meta = new Blob([
      JSON.stringify({
        key,
        version,
        writeId: crypto.randomUUID(),
        activeBatchId: 'b',
        batches: [{ id: 'b', name: '草稿', createdAt: 1, rows }],
      }),
    ])
    return (
      await app.request(endpoint, {
        method: 'PUT',
        headers: { cookie: owner, 'X-Draft-Bytes': String(meta.size) },
        body: new Blob([meta, data]),
      })
    ).status
  }
  expect(await save(0, [row('a'), row('b'), row('c')], 'abcdefghi')).toBe(200)
  const [a, b] = (await get()).draft!.batches[0]!.rows
  sqlite.exec('UPDATE orgs SET quota_storage=1')
  expect(await save(1, [a, b])).toBe(200)
  expect(await save(2, [a, row('c')], 'xyz')).toBe(403)
  sqlite.exec('UPDATE orgs SET quota_storage=NULL,quota_object_size=1')
  expect(await save(2, [a])).toBe(200)
  expect(await save(3, [row('d')], 'xyz')).toBe(403)
  expect((await get()).draft?.version).toBe(3)
  sqlite.exec('UPDATE orgs SET quota_object_size=NULL')
  const put = storage.put.bind(storage)
  let written = ''
  storage.put = async (k, data) => {
    await put(k, data)
    written = k
    sqlite.exec('UPDATE orgs SET quota_object_size=1')
  }
  expect(await save(3, [row('d')], 'xyz')).toBe(403)
  expect(await storage.stat(written)).toBeNull()
  expect((await get()).draft?.version).toBe(3)
  expect(await save(3, [])).toBe(200)
  sqlite.close()
})
