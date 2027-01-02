import { expect, it } from 'bun:test'
import type { DraftManifest } from '@allin-assets/protocol'
import { DraftQueue, choices, bindTarget } from '../src/draft'
import { prepareProject } from '../src/model'
import { endpoint } from '../src/network'

const key = 'artist:repo'
const oldFile = {
  name: '矿工.json',
  type: 'application/json',
  size: 2,
  lastModified: 7,
  blob: '01HZ3EYQFT1JZQP99KSK98GYJG',
}
const row = {
  id: 'first',
  path: 'art/矿工.json',
  source: 'zip' as const,
  file: oldFile,
  modelFormat: 'bbmodel' as const,
  editBase: { path: 'art/矿工.json', sha256: 'a'.repeat(64) },
}
const ref = {
  id: 'keep',
  path: 'note.txt',
  source: 'file' as const,
  file: { ...oldFile, name: 'note.txt' },
}
function fixture(): DraftManifest {
  return {
    key,
    version: 4,
    writeId: crypto.randomUUID(),
    activeBatchId: 'a',
    batches: [
      {
        id: 'a',
        name: '第一组',
        rows: [row, ref],
        createdAt: 0,
        title: '保留',
        description: '说明',
      },
      { id: 'b', name: '第二组', createdAt: 1, rows: [{ ...row, id: 'second' }] },
    ],
  }
}
function confirmed(m: DraftManifest): DraftManifest {
  const saved = structuredClone(m)
  saved.version++
  for (const b of saved.batches)
    for (const r of b.rows) r.file.blob ??= '01HZ3EYQFT1JZQP99KSK98GYJX'
  return saved
}
it('同路径分列表显示，优先已有草稿，普通 JSON 不误判', () => {
  const draft = fixture()
  const tree = ['art/矿工.json', 'config.json', 'rig.bbmodel'].map((path) => ({
    path,
    size: 4,
    sha256: 'b'.repeat(64),
    kind: 'file',
  }))
  const list = choices(tree, draft)
  expect(list.filter((x) => x.path === row.path).map((x) => x.batchId)).toEqual(['a', 'b'])
  expect(list.map((x) => x.path)).toContain('rig.bbmodel')
  expect(list.map((x) => x.path)).not.toContain('config.json')
})
it('同次写入丢失响应重试复用 writeId，保留其他列表与文件，后续修改串行提交', async () => {
  const draft = fixture(),
    calls: DraftManifest[] = []
  const target = bindTarget(choices([], draft)[0]!, draft)
  const queue = new DraftQueue(key, draft, async (m, blob) => {
    calls.push(m)
    if (calls.length === 1) throw Error('断网')
    if (calls.length === 2) queue.change(target, new Blob(['after']), () => {})
    expect(blob.size).toBe(calls.length === 3 ? 5 : 3)
    return confirmed(m)
  })
  queue.change(target, new Blob(['one']), () => {})
  await queue.flush()
  expect(queue.problem).toBeTruthy()
  await queue.retry()
  expect(calls.length).toBe(3)
  expect(calls[0]).toEqual(calls[1])
  expect(calls[2]!.version).toBe(5)
  expect(calls[2]!.writeId).not.toBe(calls[1]!.writeId)
  expect(calls[0]!.batches[1]).toEqual(draft.batches[1])
  expect(calls[2]!.batches[0]!.rows[1]).toEqual(ref)
  expect(calls[2]!.batches[0]!.rows[0]).toMatchObject({
    id: 'first',
    path: row.path,
    editBase: row.editBase,
    source: 'zip',
  })
  expect(draft).toEqual({ ...fixture(), writeId: draft.writeId })
  queue.stop()
})
it('早期响应在退出后失效，暂停的写入不再重试', async () => {
  const draft = fixture(),
    target = bindTarget(choices([], draft)[0]!, draft)
  const states: string[] = []
  let calls = 0
  const queue = new DraftQueue(key, draft, async (m) => {
    calls++
    queue.stop()
    return confirmed(m)
  })
  queue.change(target, new Blob(['one']), (s) => states.push(s))
  await queue.flush()
  await queue.retry()
  expect(calls).toBe(1)
  expect(states).not.toContain('synced')
})
it('导入不恢复本机状态、绝对路径和操作历史，保留嵌入纹理及动画', () => {
  const model = prepareProject({
    meta: { model_format: 'free', format_version: '5.0' },
    elements: [],
    outliner: [],
    editor_state: { save_path: 'private' },
    history: [],
    textures: [{ path: 'private', source: 'data:image/png;base64,AA==' }],
    animations: [{ name: 'idle', path: 'private' }],
  })
  const text = JSON.stringify(model)
  expect(text).not.toContain('private')
  expect(text).not.toContain('history')
  expect(text).toContain('data:image/png')
  expect(text).toContain('idle')
  expect(() => prepareProject({ elements: [] })).toThrow()
})
it('只允许 HTTPS 根地址，不允许地址中含认证信息、参数或路径', () => {
  expect(endpoint('https://example.org/')).toBe('https://example.org')
  for (const url of [
    'http://example.org',
    'https://example.org/path',
    'https://example.org/?auth',
    'https://user@example.org',
  ])
    expect(() => endpoint(url)).toThrow()
})
