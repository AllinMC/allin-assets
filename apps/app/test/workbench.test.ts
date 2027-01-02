import { it, expect } from 'bun:test'
import { defaults, moveTab, positions, readLayout } from '../src/lib/docking'
import { clipWav, peaks } from '../src/lib/wave'
import { staging, resetStagingForTests } from '../src/lib/staging'
it('跨区移动、排序和重载保留唯一面板，编辑器文件不会写进布局', () => {
  const a = moveTab(defaults(), 'details', 'bottom', 'history')
  expect(a.zones.bottom).toEqual(['changes', 'details', 'history', 'review'])
  expect(a.folded).toBe(false)
  const b = moveTab(a, 'changes', 'left', 'tree')
  const restored = readLayout(JSON.stringify(moveTab(b, 'doc:hello', 'left')))
  expect(restored.zones).toEqual(b.zones)
  expect(
    positions.flatMap((p) => restored.zones[p]).filter((key) => key === 'details'),
  ).toHaveLength(1)
  expect(moveTab(b, 'main', 'left')).toBe(b)
  expect(readLayout('{invalid')).toEqual(defaults())
})
it('暂存编辑只覆盖自己之前的草稿并检查仓库，上传内容不会被同名覆盖', () => {
  resetStagingForTests()
  staging.setScope('team/a')
  const file = new File(['ok'], 'one.json')
  staging.edit('team/a', 'one.json', file, 'original')
  staging.edit('team/a', 'one.json', file, 'original')
  expect(staging.getSnapshot().batches[0]?.rows).toHaveLength(1)
  expect(() => staging.edit('team/a', 'one.json', file, 'other')).toThrow()
  staging.addRows([{ file, path: 'two.json' }])
  expect(() => staging.edit('team/a', 'two.json', file, 'original')).toThrow()
  staging.setScope('team/b')
  expect(() => staging.edit('team/a', 'one.json', file, 'original')).toThrow()
  resetStagingForTests()
})
it('提交完成只清理已上传的快照，保留提交中替换和新增的文件', () => {
  resetStagingForTests()
  staging.setScope('team/a')
  const file = new File(['a'], 'a.json')
  const next = new File(['b'], 'a.json')
  const id = staging.ensureBatch()
  staging.addRows([{ file }, { file, path: 'b.json' }])
  const sent = staging.getSnapshot().batches[0]!.rows
  staging.replaceFile('team/a', sent[0]!.id, next, file)
  staging.addRows([{ file, path: 'c.json' }])
  staging.finishSubmission(id, sent)
  const remaining = staging.getSnapshot().batches[0]!.rows
  expect(remaining.map((r) => r.path)).toEqual(['a.json', 'c.json'])
  expect(remaining[0]!.file).toBe(next)
  staging.finishSubmission(id, remaining)
  expect(staging.getSnapshot().batches).toHaveLength(0)
  resetStagingForTests()
})
it('WAV 选区以采样帧截取、应用音量并保留双声道顺序', async () => {
  const buffer = {
    length: 4,
    sampleRate: 4,
    numberOfChannels: 2,
    getChannelData: (c: number) => (c ? [0, -0.5, 1, 0] : [1, 0.5, -1, 0]),
  } as unknown as AudioBuffer
  const bytes = await clipWav(buffer, 0.25, 0.75, 0.5).arrayBuffer()
  const view = new DataView(bytes)
  expect(bytes.byteLength).toBe(52)
  expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('RIFF')
  expect(view.getUint16(22, true)).toBe(2)
  expect(view.getUint32(40, true)).toBe(8)
  expect(view.getInt16(44, true)).toBe(8192)
  expect(view.getInt16(46, true)).toBe(-8192)
  expect(view.getInt16(48, true)).toBe(-16384)
  expect(peaks(buffer, 4)).toEqual([100, 50, 100, 0])
  expect(() => clipWav(buffer, 1, 0, 1)).toThrow()
})

it('BBModel 允许纯网格与分组动画，拦截无效顶点引用', async () => {
  const { parseModel } = await import('../src/components/studio/model-scene')
  const face = { vertices: ['a', 'b', 'c'], uv: { a: [1, 1], b: [0, 0], c: [1, 0] }, texture: 0 }
  const shape = {
    type: 'mesh',
    vertices: { a: [0, 0, 0], b: [1, 0, 0], c: [0, 1, 0] },
    faces: { f: face },
  }
  const raw = { elements: [shape], animations: [{ name: 'fly', length: 1.2 }] }
  expect(parseModel(raw).meshes).toBe(1)
  expect(parseModel(raw).clips[0]?.name).toBe('fly')
  face.vertices[2] = 'missing'
  expect(() => parseModel(raw)).toThrow('顶点')
})
