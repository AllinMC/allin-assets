import { expect, it } from 'bun:test'
import {
  DraftConflict,
  getDraft,
  putDraft,
  type DraftManifest,
  type Transport,
} from '@allin-assets/api-client'
import { DraftQueue, bindTarget, patch } from '../src/draft'
import { Catalog } from '../src/library'
import { sha256Hex } from '@allin-assets/api-client'
const row = bindTarget(
  {
    path: '目录/示例.bbmodel',
    entry: { path: '目录/示例.bbmodel', sha256: 'a'.repeat(64), kind: 'file', size: 1 },
  },
  null,
)
const file = new Blob(['第一笔修改'])
const key = 'account:repository'
const manifest = patch(key, null, row, file)
const api = '/orgs/test/repos/sample/draft'
function confirmed(m: DraftManifest) {
  const draft = structuredClone(m)
  draft.version++
  for (const b of draft.batches)
    for (const r of b.rows) r.file.blob ??= '01HZ3EYQFT1JZQP99KSK98GYJG'
  return draft
}

it('暂存上传按 UTF-8 字节切分，提交清单带源摘要，回执须匹配账号、写入标识与版本', async () => {
  const draft = confirmed(manifest)
  const send: Transport = async (path, options) => {
    expect(path).toBe(api)
    const bytes = Number(new Headers(options?.headers).get('X-Draft-Bytes'))
    const body = options!.body as Blob
    expect(JSON.parse(await body.slice(0, bytes).text())).toEqual(manifest)
    expect(await body.slice(bytes).text()).toBe(await file.text())
    return Response.json({ draft })
  }
  expect(await putDraft(send, api, manifest, [file])).toEqual(draft)
  expect(draft.batches[0]!.rows[0]!.editBase?.sha256).toBe('a'.repeat(64))
  for (const values of [
    { writeId: 'unexpected' },
    { version: 0 },
    { key: 'wrong' },
    { batches: [] },
  ]) {
    await expect(
      putDraft(async () => Response.json({ draft: { ...draft, ...values } }), api, manifest, [
        file,
      ]),
    ).rejects.toThrow()
  }
  await expect(
    getDraft(async () => Response.json({ key: 'other', draft: null }), api, key),
  ).rejects.toThrow()
})
it('409 后禁止自动覆盖，对单文件连续修改只发送最后的内容', async () => {
  const sent: string[] = []
  const queue = new DraftQueue(key, null, async (_, data) => {
    sent.push(await data.text())
    throw new DraftConflict()
  })
  queue.change(row, new Blob(['1']), () => {})
  queue.change(row, new Blob(['2']), () => {})
  await queue.flush()
  queue.change(row, new Blob(['3']), () => {})
  await queue.retry()
  expect(sent).toEqual(['2'])
  expect(queue.problem).toBeInstanceOf(DraftConflict)
  queue.stop()
})
it('未标记的模型 JSON 可按内容检测，普通 JSON 排除，主线内容必须符合摘要', async () => {
  const model = JSON.stringify({ meta: { format_version: '5.0' }, elements: [], outliner: [] })
  const other = JSON.stringify({ elements: [], textures: {} })
  const tree = {
    revision: 1,
    entries: await Promise.all(
      [model, other].map(async (s, i) => ({
        path: i + '.json',
        sha256: await sha256Hex(new TextEncoder().encode(s).buffer),
        size: s.length,
        kind: 'file',
      })),
    ),
  }
  const queue = new DraftQueue(key, null, async (m) => confirmed(m))
  let bad = false
  const repo = new Catalog(
    async (path) => new Response(!bad && path.endsWith(tree.entries[0]!.sha256) ? model : other),
    '/orgs/test/repos/sample',
    tree,
    queue,
  )
  expect(repo.items).toHaveLength(0)
  await repo.detect('', () => true)
  expect(repo.items.map((c) => c.path)).toEqual(['0.json'])
  expect((await repo.open(repo.items[0]!)).meta).toBeDefined()
  bad = true
  await expect(repo.open(repo.items[0]!)).rejects.toThrow()
})
