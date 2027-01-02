/** 以 Blockbench 5 的编辑坐标读写。仅在关键帧序列化边界转换旧版轴向。 */
export type Vec = [number, number, number]
export type Axis = 'x' | 'y' | 'z'
export type Channel = 'rotation' | 'position' | 'scale'
export type Key = {
  uuid?: string
  channel: string
  time: number
  interpolation?: string
  data_points?: Partial<Record<Axis, number | string>>[]
}
export type Animator = {
  name?: string
  type?: string
  rotation_global?: boolean
  quaternion_interpolation?: boolean
  keyframes?: Key[]
}
export type Clip = {
  name: string
  length: number
  loop?: string
  animators?: Record<string, Animator>
}
export type Part = {
  uuid?: string
  name?: string
  origin?: Vec
  rotation?: Vec
  visibility?: boolean
  children?: (string | Part)[]
}
export type Rig = {
  meta?: { format_version?: string; format?: string }
  groups?: Part[]
  outliner?: (string | Part)[]
  animations?: Clip[]
}
export type Joint = { id: string; node: Part; depth: number; parent?: string }
export const axes: Axis[] = ['x', 'y', 'z']
export function joints(rig: Rig) {
  const groups = new Map((rig.groups ?? []).map((g) => [g.uuid, g]))
  const result: Joint[] = []
  const seen = new Set<string>()
  function visit(nodes: (Part | string)[], depth: number, parent?: string) {
    if (depth > 100) throw Error('骨骼层级过深')
    for (const part of nodes) {
      if (typeof part === 'string' || !part.uuid) continue
      const id = part.uuid
      if (seen.has(id) || ['__proto__', 'constructor', 'prototype'].includes(id))
        throw Error('无效或重复的骨骼标识')
      seen.add(id)
      const node = groups.get(id) ?? part
      result.push({ id, node, depth, parent })
      visit(part.children ?? [], depth + 1, id)
    }
  }
  visit(rig.outliner ?? [], 0)
  return result
}
export function signs(rig: Rig, channel: Channel): Vec {
  const v = Number.parseInt(rig.meta?.format_version ?? rig.meta?.format ?? '5', 10)
  return v < 5 && channel !== 'scale' ? [-1, channel === 'rotation' ? -1 : 1, 1] : [1, 1, 1]
}
/** 支持作者用 -45+360 一类常量写完整旋转，不执行动态表达式。 */
export function axisNumber(value: string | number): number {
  if (typeof value === 'number') return value
  if (typeof value !== 'string' || value.length > 128) return NaN
  const expression = value.trim()
  // Blockbench 5.2.2 将字符串交给 Molang。带符号的指数在该版本中
  // 被当作加减项，如 "-1e-06" 的结果是 -6。JSON 数字则保持原值。
  const exp = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)[eE]([+-]\d+)$/.exec(expression)
  if (exp) return Number(exp[1])
  const n = Number(expression)
  if (Number.isFinite(n)) return n
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s*[+-]\s*(?:\d+(?:\.\d*)?|\.\d+))+$/.test(expression))
    return NaN
  return expression
    .replace(/\s/g, '')
    .match(/[+-]?[\d.]+/g)!
    .reduce((sum, term) => sum + Number(term), 0)
}
export function readValue(rig: Rig, channel: Channel, k: Key, point = 0): Vec {
  const data = k.data_points?.[point] ?? k.data_points?.[0]
  const sign = signs(rig, channel)
  return axes.map(
    (axis, i) => axisNumber(data?.[axis] ?? (channel === 'scale' ? 1 : 0)) * sign[i]!,
  ) as Vec
}
export const sameTime = (a: number, b: number) => Math.abs(a - b) < 1 / 1200
export function framesFor(clip: Clip | undefined, id: string, channel: Channel) {
  return (clip?.animators?.[id]?.keyframes ?? [])
    .filter((k) => k.channel === channel)
    .sort((a, b) => a.time - b.time)
}
export function editable(frame: Key | undefined) {
  return (
    !frame ||
    (frame.data_points?.length === 1 &&
      axes.every((a) => Number.isFinite(axisNumber(frame.data_points?.[0]?.[a] ?? 0))))
  )
}
export function putFrame(
  rig: Rig,
  clip: Clip,
  bone: Joint,
  channel: Channel,
  time: number,
  value: Vec,
  mode?: string,
) {
  if (!value.every(Number.isFinite) || !Number.isFinite(time) || time < 0 || time > clip.length)
    throw Error('关键帧时间或数值越界')
  const track = clip.animators?.[bone.id]
  const items = track?.keyframes ?? []
  const old = items.find((k) => k.channel === channel && sameTime(time, k.time))
  if (!editable(old)) throw Error('表达式或双值帧仅提供只读调试，请在源码中编辑')
  const sign = signs(rig, channel)
  const data = { ...old?.data_points?.[0] }
  axes.forEach((axis, i) => {
    data[axis] = String(Number((value[i]! * sign[i]!).toFixed(6)))
  })
  const key: Key = {
    ...old,
    uuid: old?.uuid ?? crypto.randomUUID(),
    channel,
    time: old?.time ?? time,
    interpolation: mode ?? old?.interpolation ?? 'linear',
    data_points: [data],
  }
  return {
    ...track,
    type: track?.type ?? 'bone',
    name: track?.name ?? bone.node.name,
    keyframes: old ? items.map((k) => (k === old ? key : k)) : [...items, key],
  }
}
export function moveFrame(clip: Clip, bone: string, frame: Key, time: number | null) {
  const track = clip.animators?.[bone]
  if (!track?.keyframes?.includes(frame)) throw Error('未选中关键帧')
  if (time === null) return { ...track, keyframes: track.keyframes.filter((k) => k !== frame) }
  if (!Number.isFinite(time) || time < 0 || time > clip.length) throw Error('关键帧超出片段范围')
  if (
    track.keyframes.some(
      (k) => k !== frame && k.channel === frame.channel && sameTime(k.time, time),
    )
  )
    throw Error('该时间已有关键帧')
  return { ...track, keyframes: track.keyframes.map((k) => (k === frame ? { ...k, time } : k)) }
}
export type Change = { apply: () => void; undo: () => void }
export function patch<T extends object, K extends keyof T>(obj: T, key: K, value: T[K]): Change {
  const exists = Object.hasOwn(obj, key)
  const previous = obj[key]
  return {
    apply: () => {
      obj[key] = value
    },
    undo: () => {
      if (exists) obj[key] = previous
      else delete obj[key]
    },
  }
}

export function combined(changes: Change[]): Change {
  return {
    apply() {
      for (const c of changes) c.apply()
    },
    undo() {
      for (let i = changes.length - 1; i >= 0; i--) changes[i]!.undo()
    },
  }
}
/** 分组和立方体使用绝对坐标，网格顶点是相对于网格原点的局部坐标。 */
export function translateJoint(
  doc: Rig & { elements: (Part & { from?: Vec; to?: Vec })[] },
  joint: Joint,
  delta: Vec,
): Change {
  const nodes = new Map(joints(doc).map((j) => [j.id, j.node]))
  const shapes = new Map(doc.elements.map((i) => [i.uuid, i]))
  const changes: Change[] = []
  const shift = (v: Vec = [0, 0, 0]) => v.map((n, i) => n + delta[i]!) as Vec
  function walk(items: (string | Part)[], inside = false) {
    for (const item of items) {
      if (typeof item === 'string') {
        const shape = shapes.get(item)
        if (inside && shape) {
          changes.push(patch(shape, 'origin', shift(shape.origin)))
          if (shape.from && shape.to)
            changes.push(
              patch(shape, 'from', shift(shape.from)),
              patch(shape, 'to', shift(shape.to)),
            )
        }
      } else {
        const branch = inside || item.uuid === joint.id
        const node = nodes.get(item.uuid ?? '') ?? item
        if (branch) changes.push(patch(node, 'origin', shift(node.origin)))
        walk(item.children ?? [], branch)
      }
    }
  }
  walk(doc.outliner ?? [])
  return combined(changes)
}

/** 部分导出器省略了不可见的方块面。Blockbench 读取时要求六个面均有定义。 */
export function serializeModel(source: Record<string, unknown>) {
  if (!Array.isArray(source.elements)) throw Error('模型缺少 elements')
  const elements = source.elements.map((shape) => {
    if (shape?.type !== 'cube' || !shape.faces) return shape
    const faces = { ...shape.faces }
    for (const side of ['north', 'east', 'south', 'west', 'up', 'down']) {
      faces[side] ??= { texture: null, uv: [0, 0, 0, 0] }
    }
    return { ...shape, faces }
  })
  return JSON.stringify({ ...source, elements })
}
