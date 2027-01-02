import * as T from 'three'
import {
  joints,
  readValue,
  sameTime,
  type Vec,
  type Rig,
  type Clip,
  type Channel,
  type Joint,
  type Key,
} from './rig'

export const rad = Math.PI / 180
const channels: Channel[] = ['rotation', 'position', 'scale']
function angles(v: Vec): T.Euler {
  return new T.Euler(v[0] * rad, v[1] * rad, v[2] * rad, 'ZYX')
}
export type Bone = Joint & { group: T.Group; offset: T.Vector3 }
export function makeBones(rig: Rig, root: T.Group) {
  const result = new Map<string, Bone>()
  for (const j of joints(rig)) {
    const parent = j.parent ? result.get(j.parent) : null
    const group = new T.Group()
    group.name = j.id
    const offset = new T.Vector3(...(j.node.origin ?? [0, 0, 0]))
    if (parent) offset.sub(new T.Vector3(...(parent.node.origin ?? [0, 0, 0])))
    group.position.copy(offset)
    group.rotation.copy(angles(j.node.rotation ?? [0, 0, 0]))
    group.visible = j.node.visibility !== false
    ;(parent?.group ?? root).add(group)
    result.set(j.id, { ...j, group, offset })
  }
  return result
}
type Track = { keys: Key[]; values: Vec[]; posts: Vec[] }
const cache = new WeakMap<Key[], Map<Channel, Track>>()
function track(rig: Rig, items: Key[], channel: Channel) {
  let all = cache.get(items)
  if (!all) {
    all = new Map()
    cache.set(items, all)
  }
  const found = all.get(channel)
  if (found) return found
  const keys = items
    .filter(
      (k) =>
        k.channel === channel &&
        Number.isFinite(k.time) &&
        readValue(rig, channel, k).every(Number.isFinite),
    )
    .sort((a, b) => a.time - b.time)
  const result = {
    keys,
    values: keys.map((k) => readValue(rig, channel, k)),
    posts: keys.map((k) => readValue(rig, channel, k, 1)),
  }
  all.set(channel, result)
  return result
}
export function evaluate(
  rig: Rig,
  clip: Clip | undefined,
  id: string,
  channel: Channel,
  time: number,
): Vec {
  const fallback: Vec = channel === 'scale' ? [1, 1, 1] : [0, 0, 0]
  const items = clip?.animators?.[id]?.keyframes
  if (!items) return fallback
  const { keys, values, posts } = track(rig, items, channel)
  if (!keys.length) return fallback
  const i = keys.findIndex((k) => k.time >= time || sameTime(k.time, time))
  if (i < 0) return posts.at(-1)!
  const b = keys[i]!
  if (i === 0 || sameTime(time, b.time)) return values[i]!
  const a = keys[i - 1]!,
    from = posts[i - 1]!,
    to = values[i]!
  if (a.interpolation === 'step') return from
  const t = (time - a.time) / (b.time - a.time)
  const smooth = a.interpolation === 'catmullrom' || b.interpolation === 'catmullrom'
  const loop = clip?.loop === 'loop' && keys.length >= 3
  const v0 =
    (a.data_points?.length === 1 ? (posts[i - 2] ?? (loop ? posts.at(-2) : undefined)) : null) ??
    from
  const v3 =
    (b.data_points?.length === 1 ? (values[i + 1] ?? (loop ? values[1] : undefined)) : null) ?? to
  return from.map((x, j) => {
    const y = to[j]!
    if (!smooth) return x + (y - x) * t
    const m0 = (y - v0[j]!) / 2,
      m1 = (v3[j]! - x) / 2
    return (1 - t) * (1 - t) * ((1 + 2 * t) * x + t * m0) + t * t * ((3 - 2 * t) * y + (t - 1) * m1)
  }) as Vec
}
export function poseBones(
  rig: Rig,
  bones: Map<string, Bone>,
  clip: Clip | undefined,
  time: number,
) {
  for (const { id, node, group, offset } of bones.values()) {
    group.position.copy(offset)
    group.rotation.copy(angles(node.rotation ?? [0, 0, 0]))
    group.scale.setScalar(1)
    group.visible = node.visibility !== false
    const animator = clip?.animators?.[id]
    if (!animator) continue
    for (const channel of channels) {
      const v = evaluate(rig, clip, id, channel, time)
      if (channel === 'position') group.position.add(new T.Vector3(...v))
      if (channel === 'scale') group.scale.set(v[0] || 0.00001, v[1] || 0.00001, v[2] || 0.00001)
      if (channel === 'rotation') {
        if (animator.quaternion_interpolation)
          group.quaternion.multiply(new T.Quaternion().setFromEuler(angles(v)))
        else
          group.rotation.set(
            group.rotation.x + v[0] * rad,
            group.rotation.y + v[1] * rad,
            group.rotation.z + v[2] * rad,
            'ZYX',
          )
        if (animator.rotation_global && group.parent)
          group.quaternion.premultiply(group.parent.getWorldQuaternion(new T.Quaternion()).invert())
      }
    }
  }
}
