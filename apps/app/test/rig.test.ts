import { it, expect } from 'bun:test'
import { Group, Vector3 } from 'three'
import {
  axisNumber,
  serializeModel,
  joints,
  patch,
  putFrame,
  moveFrame,
  readValue,
  translateJoint,
  type Clip,
  type Rig,
  type Vec,
} from '../src/components/studio/rig'
import { makeBones, poseBones, evaluate } from '../src/components/studio/rig-pose'

function sample(version: string) {
  const frame = {
    channel: 'rotation',
    time: 0.5,
    interpolation: 'linear',
    data_points: [{ x: '10', y: '-25', z: '30' }],
    uuid: 'kf',
  }
  const clip: Clip = {
    name: 'walk',
    length: 1,
    animators: { b: { type: 'bone', keyframes: [frame] } },
  }
  const b = { name: 'tail', uuid: 'b', origin: [3, 2, 0] as Vec }
  const rig: Rig = {
    meta: { format_version: version },
    outliner: [
      {
        uuid: 'a',
        origin: [1, 2, 0],
        rotation: [0, 0, 90],
        children: [version === '4.10' ? b : { uuid: 'b' }],
      },
    ],
    groups: version === '4.10' ? [] : [b],
    animations: [clip],
  }
  return { rig, b, clip, frame }
}
it('BBModel 4.x 的 X 位移、XY 旋转仅在序列化边界变号，5.x 原样保留', () => {
  for (const v of ['4.10', '5.0']) {
    const { rig, clip, frame, b } = sample(v)
    expect(readValue(rig, 'rotation', frame)).toEqual(v === '4.10' ? [-10, 25, 30] : [10, -25, 30])
    const joint = joints(rig)[1]!
    expect(joint.node).toBe(b)
    const updated = putFrame(rig, clip, joint, 'position', 0.25, [3, 2, 1])
    const added = updated.keyframes!.at(-1)!
    expect(added.data_points?.[0]?.x).toBe(v === '4.10' ? '-3' : '3')
    expect(readValue(rig, 'position', added)).toEqual([3, 2, 1])
    const edited = putFrame(rig, clip, joint, 'rotation', 0.5, [7, 14, 21])
    expect(edited.keyframes?.length).toBe(1)
    expect(edited.keyframes?.[0]?.uuid).toBe('kf')
    expect(edited.keyframes?.[0]?.data_points?.[0]?.y).toBe(v === '4.10' ? '-14' : '14')
  }
})
it('父级 Z 旋转继承、绝对原点差、全局旋转抵消', () => {
  const { rig, clip } = sample('5.0')
  const root = new Group()
  const bones = makeBones(rig, root)
  clip.animators!.b = {
    rotation_global: true,
    keyframes: [{ channel: 'rotation', time: 0, data_points: [{ x: 0, y: 0, z: 0 }] }],
  }
  poseBones(rig, bones, clip, 0)
  root.updateMatrixWorld(true)
  const m = bones.get('b')!.group.matrixWorld
  const pos = new Vector3().setFromMatrixPosition(m)
  expect(pos.x).toBeCloseTo(1, 7)
  expect(pos.y).toBeCloseTo(4, 7)
  expect(m.elements[0]).toBeCloseTo(1, 7)
  expect(m.elements[1]).toBeCloseTo(0, 7)
})
it('移动骨骼保留相对位置，撤销恢复原始结构', () => {
  const { rig, b } = sample('5.0')
  const shape = { uuid: 'box', from: [0, 0, 0] as Vec, to: [1, 1, 1] as Vec }
  const data = { ...rig, elements: [shape] }
  const root = data.outliner![0]!
  if (typeof root === 'string') throw Error()
  root.children!.push('box')
  const before = JSON.stringify(data)
  const move = translateJoint(data, joints(data)[0]!, [2, 4, 1])
  move.apply()
  expect(b.origin).toEqual([5, 6, 1])
  expect(shape.from).toEqual([2, 4, 1])
  move.undo()
  expect(JSON.stringify(data)).toEqual(before)
})
it('插帧、移动冲突、删帧、撤销与表达式保护', () => {
  const { rig, clip, frame } = sample('5.0')
  const joint = joints(rig)[1]!
  const edit = patch(clip, 'animators', { b: putFrame(rig, clip, joint, 'rotation', 0, [0, 0, 0]) })
  edit.apply()
  expect(evaluate(rig, clip, 'b', 'rotation', 0.25)).toEqual([5, -12.5, 15])
  expect(() => moveFrame(clip, 'b', frame, 0)).toThrow('已有')
  expect(moveFrame(clip, 'b', frame, null).keyframes).toHaveLength(1)
  expect(moveFrame(clip, 'b', frame, 0.75).keyframes![0]!.time).toBe(0.75)
  edit.undo()
  expect(clip.animators!.b!.keyframes).toHaveLength(1)
  frame.data_points[0]!.x = 'query.anim_time'
  expect(() => putFrame(rig, clip, joint, 'rotation', 0.5, [0, 0, 0])).toThrow('表达式')
})

it('常量整圈旋转按原值插补，保留方向且不求值动态脚本', () => {
  const { rig, clip, frame } = sample('4.10')
  frame.time = 0
  frame.data_points = [{ x: '0', y: '-45', z: '0' }]
  clip.animators!.b!.keyframes!.push({ ...frame, time: 1, data_points: [{ y: '-45-360' }] })
  expect(evaluate(rig, clip, 'b', 'rotation', 0.5)).toEqual([0, 225, 0])
  expect(axisNumber('-1e-06')).toBe(-6)
  expect(axisNumber(-1e-6)).toBe(-0.000001)
  expect(axisNumber('-45 + 360')).toBe(315)
  expect(axisNumber('1.5 - .5 + 2')).toBe(3)
  expect(axisNumber('1 2+3')).toBeNaN()
  expect(axisNumber('query.anim_time + 2')).toBeNaN()
  expect(axisNumber('1;throw Error()')).toBeNaN()
})

it('只为导出副本补全不可见面，保留原有贴图、元数据与零长度姿态', async () => {
  const { parseModel } = await import('../src/components/studio/model-scene')
  const source = {
    meta: { format_version: '4.10' },
    elements: [
      {
        type: 'cube',
        from: [0, 0, 0],
        to: [1, 2, 3],
        faces: { south: { texture: 1 } },
        custom: 'kept',
      },
    ],
    animations: [{ name: 'pose', length: 0 }],
  }
  const exported = JSON.parse(serializeModel(source))
  expect(exported.elements[0].faces.north.texture).toBeNull()
  expect(exported.elements[0].faces.south.texture).toBe(1)
  expect(exported.elements[0].custom).toBe('kept')
  expect(Object.keys(source.elements[0]!.faces)).toEqual(['south'])
  expect(parseModel(exported).clips[0]!.length).toBe(0)
})
