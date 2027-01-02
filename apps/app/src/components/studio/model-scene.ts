import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

type Vec = [number, number, number]
type Face = { texture?: number | string | null; uv?: number[]; rotation?: number }
type Part = {
  uuid?: string
  origin?: Vec
  rotation?: Vec
  visibility?: boolean
  children?: (string | Part)[]
}
type Cube = Part & { from: Vec; to: Vec; inflate?: number; faces?: Record<string, Face | null> }
type PolygonMesh = Part & {
  vertices: Record<string, Vec>
  faces: Record<
    string,
    { vertices: string[]; uv?: Record<string, [number, number]>; texture?: number | string | null }
  >
}
type Shape = Cube | PolygonMesh
type Key = {
  time: number
  channel: string
  interpolation?: string
  data_points?: { x?: string | number; y?: string | number; z?: string | number }[]
}
type Clip = { name: string; length: number; animators?: Record<string, { keyframes?: Key[] }> }
type Document = {
  elements: Shape[]
  outliner?: (string | Part)[]
  groups?: Part[]
  textures?: { source?: string; uv_width?: number; uv_height?: number; id?: string }[]
  resolution?: { width?: number; height?: number }
  animations?: Clip[]
}
type Bone = { group: T.Group; position: T.Vector3; angles: Vec }
const rad = Math.PI / 180
function vector(v: Vec | undefined) {
  if (!v) return new T.Vector3()
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) throw Error('模型坐标无效')
  return new T.Vector3(...v)
}
function pose(group: T.Object3D, v: Vec) {
  group.rotation.set(v[0] * rad, v[1] * rad, v[2] * rad, 'ZYX')
}
type Frame = { time: number; value: T.Vector3; step: boolean }
function sample(keys: Frame[], time: number) {
  let i = 1
  while (i < keys.length && keys[i]!.time <= time) i++
  const a = keys[i - 1]!,
    b = keys[i]
  if (!b || a.step || time <= a.time) return a.value
  return a.value.clone().lerp(b.value, (time - a.time) / (b.time - a.time))
}

export function parseModel(raw: unknown) {
  const doc = raw as Document
  if (!Array.isArray(doc?.elements)) throw Error('模型坐标、材质或贴图尺寸无效')
  if (doc.elements.length > 12000 || (doc.textures?.length ?? 0) > 128)
    throw Error('模型超过浏览器预览预算')
  const elements = doc.elements.filter((c) => c && ('vertices' in c || ('from' in c && 'to' in c)))
  if (!elements.length) throw Error('没有可渲染的方块或网格')
  let triangles = 0
  let meshes = 0
  for (const item of elements) {
    if ('vertices' in item) {
      meshes++
      if (!item.vertices || !item.faces) throw Error('网格缺少顶点或面')
      for (const face of Object.values(item.faces)) {
        if (!Array.isArray(face.vertices) || face.vertices.length > 4)
          throw Error('仅支持三角面和四边面')
        for (const id of face.vertices) {
          if (!Object.hasOwn(item.vertices, id)) throw Error('面引用了不存在的顶点')
          vector(item.vertices[id])
          const uv = face.uv?.[id]
          if (uv && (!Array.isArray(uv) || uv.length !== 2 || !uv.every(Number.isFinite)))
            throw Error('纹理坐标无效')
        }
        triangles += Math.max(0, face.vertices.length - 2)
      }
    } else {
      vector(item.from)
      vector(item.to)
      triangles += 12
    }
    if (triangles > 300000) throw Error('面数过多，请在本地工具中查看')
  }
  const clips = (doc.animations ?? []).filter(
    (a) => typeof a?.name === 'string' && Number.isFinite(a.length) && a.length > 0,
  )
  return { ...doc, elements, clips, meshes }
}
export type ModelInfo = ReturnType<typeof parseModel>

export function buildScene(container: HTMLDivElement, doc: ModelInfo) {
  const scene = new T.Scene()
  const root = new T.Group()
  scene.add(root)
  const textures: T.Texture[] = []
  const materials = new Map<number, T.MeshBasicMaterial>()
  const bones = new Map<string, Bone>()
  const lookup = new Map(doc.elements.map((c) => [c.uuid, c]))
  const groups = new Map(doc.groups?.map((g) => [g.uuid, g]))
  const used = new Set<Shape>()
  const faces = ['east', 'west', 'up', 'down', 'south', 'north']
  const geometries = new Set<T.BufferGeometry>()
  let dirty = true
  let disposed = false
  let untextured = 0
  let unsupported = false
  const resolution = doc.resolution
  function material(id: number) {
    if (materials.has(id)) return materials.get(id)!
    const source = doc.textures?.[id]?.source
    const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true, alphaTest: 0.1 })
    if (source && /^data:image\/(png|jpeg|webp);base64,/i.test(source)) {
      const tex = new T.TextureLoader().load(
        source,
        () => {
          if (!disposed) dirty = true
        },
        undefined,
        () => {
          if (!disposed) {
            mat.map = null
            mat.needsUpdate = true
            untextured++
            dirty = true
          }
        },
      )
      tex.colorSpace = T.SRGBColorSpace
      tex.magFilter = T.NearestFilter
      tex.minFilter = T.NearestFilter
      tex.generateMipmaps = false
      textures.push(tex)
      mat.map = tex
    } else {
      mat.color.set('#889ec9')
      untextured++
    }
    if (id === -2) mat.color.set('#99ace0')
    materials.set(id, mat)
    return mat
  }
  // 将同一骨骼、同一贴图上的面合并，避免每个方块独立发起六次绘制。
  function visit(parts: (string | Part)[], parent: T.Group, origin: T.Vector3, depth = 0) {
    if (depth > 100) throw Error('骨骼层级过深')
    const buckets = new Map<number, { points: number[]; uv: number[]; light: number[] }>()
    const box = new T.BoxGeometry(1, 1, 1)
    const pos = box.getAttribute('position')
    for (const part of parts) {
      const cube = typeof part === 'string' ? lookup.get(part) : undefined
      if (!cube) {
        if (typeof part === 'string') continue
        const node = { ...groups.get(part.uuid), ...part }
        const pivot = vector(node.origin)
        const group = new T.Group()
        group.position.copy(pivot).sub(origin)
        group.visible = node.visibility !== false
        const angles = vector(node.rotation).toArray()
        pose(group, angles)
        parent.add(group)
        if (node.uuid) bones.set(node.uuid, { group, angles, position: group.position.clone() })
        visit(node.children ?? [], group, pivot, depth + 1)
        continue
      }
      if (used.has(cube)) continue
      used.add(cube)
      if (cube.visibility === false) continue
      if ('vertices' in cube) {
        // Blockbench 网格的顶点坐标以网格自身原点为基准，UV 按顶点 ID 存放。
        const offset = vector(cube.origin).sub(origin)
        const rotation = new T.Euler(...vector(cube.rotation).multiplyScalar(rad).toArray(), 'ZYX')
        for (const face of Object.values(cube.faces)) {
          if (face.texture === null || face.vertices.length < 3) continue
          const id = face.texture == null ? -2 : Number(String(face.texture).replace(/^#/, ''))
          const texture = doc.textures?.[id]
          const w = texture?.uv_width || resolution?.width || 16
          const h = texture?.uv_height || resolution?.height || 16
          const bucket = buckets.get(id) ?? { points: [], uv: [], light: [] }
          buckets.set(id, bucket)
          const vertices = face.vertices.map((key) =>
            vector(cube.vertices[key]).applyEuler(rotation).add(offset),
          )
          const normal = new T.Triangle(vertices[0]!, vertices[1]!, vertices[2]!).getNormal(
            new T.Vector3(),
          )
          const light = 0.82 + 0.18 * normal.y
          for (const n of vertices.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
            const point = vertices[n]!
            const [u, v] = face.uv?.[face.vertices[n]!] ?? [0, 0]
            bucket.points.push(point.x, point.y, point.z)
            bucket.uv.push(u / w, 1 - v / h)
            bucket.light.push(light, light, light)
          }
        }
        continue
      }
      const from = vector(cube.from),
        to = vector(cube.to),
        pivot = vector(cube.origin)
      const center = from.clone().add(to).multiplyScalar(0.5)
      const size = to
        .clone()
        .sub(from)
        .addScalar(2 * (Number(cube.inflate) || 0))
      const rotation = new T.Euler(...vector(cube.rotation).multiplyScalar(rad).toArray(), 'ZYX')
      faces.forEach((name, i) => {
        const face = cube.faces?.[name]
        if (cube.faces && (!face || face.texture === null)) return
        const id = face?.texture == null ? -2 : Number(String(face.texture).replace(/^#/, ''))
        const texture = doc.textures?.[id]
        const w = texture?.uv_width || resolution?.width || 16,
          h = texture?.uv_height || resolution?.height || 16
        const [u = 0, v = 0, r = w, b = h] = face?.uv ?? []
        const coords = [
          [u, v],
          [r, v],
          [r, b],
          [u, b],
        ]
        const turns = Math.round((face?.rotation ?? 0) / 90)
        const bucket = buckets.get(id) ?? { points: [], uv: [], light: [] }
        buckets.set(id, bucket)
        for (const n of [0, 2, 1, 2, 3, 1]) {
          const point = new T.Vector3()
            .fromBufferAttribute(pos, i * 4 + n)
            .multiply(size)
            .add(center)
            .sub(pivot)
            .applyEuler(rotation)
            .add(pivot)
            .sub(origin)
          bucket.points.push(point.x, point.y, point.z)
          const coord = coords[((([0, 1, 3, 2][n]! - turns) % 4) + 4) % 4]!
          bucket.uv.push(coord[0]! / w, 1 - coord[1]! / h)
          const light = [0.84, 0.71, 1, 0.53, 0.95, 0.79][i]!
          bucket.light.push(light, light, light)
        }
      })
    }
    box.dispose()
    for (const [id, bucket] of buckets) {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(bucket.points, 3))
      geo.setAttribute('uv', new T.Float32BufferAttribute(bucket.uv, 2))
      geo.setAttribute('color', new T.Float32BufferAttribute(bucket.light, 3))
      geometries.add(geo)
      parent.add(new T.Mesh(geo, material(id)))
    }
  }
  doc.elements.forEach((c, i) => {
    if (!c.uuid) {
      c.uuid = '__cube_' + i
      lookup.set(c.uuid, c)
    }
  })
  visit(doc.outliner ?? [], root, new T.Vector3())
  visit(
    doc.elements.filter((c) => !used.has(c)).map((c) => c.uuid!),
    root,
    new T.Vector3(),
  )
  const clips = doc.clips.map((clip) => {
    const tracks: { bone: Bone; channel: string; frames: Frame[] }[] = []
    for (const [id, animator] of Object.entries(clip.animators ?? {})) {
      const bone = bones.get(id)
      if (!bone) continue
      for (const channel of ['position', 'rotation', 'scale']) {
        const frames: Frame[] = []
        for (const k of animator.keyframes ?? []) {
          if (k.channel !== channel || !Number.isFinite(k.time)) continue
          const p = k.data_points?.[0],
            base = channel === 'scale' ? 1 : 0
          const v = new T.Vector3(Number(p?.x ?? base), Number(p?.y ?? base), Number(p?.z ?? base))
          if (!v.toArray().every(Number.isFinite)) {
            unsupported = true
            continue
          }
          frames.push({ time: k.time, value: v, step: k.interpolation === 'step' })
        }
        if (frames.length)
          tracks.push({ bone, channel, frames: frames.sort((a, b) => a.time - b.time) })
      }
    }
    return tracks
  })
  function seek(index: number, t: number) {
    for (const { group, position, angles } of bones.values()) {
      group.position.copy(position)
      group.scale.setScalar(1)
      pose(group, angles)
    }
    for (const { bone, channel, frames } of clips[index] ?? []) {
      const v = sample(frames, t)
      if (channel === 'position') bone.group.position.add(v)
      if (channel === 'scale') bone.group.scale.copy(v)
      if (channel === 'rotation') pose(bone.group, v.clone().add(vector(bone.angles)).toArray())
    }
    dirty = true
  }
  seek(0, 0)
  const bounds = new T.Box3().setFromObject(root)
  if (doc.meshes && doc.clips[0]) {
    // 技能模型的首帧常缩放到零，采样动作避免镜头贴入模型。
    for (const fraction of [0.25, 0.5, 0.75, 1]) {
      seek(0, doc.clips[0].length * fraction)
      bounds.union(new T.Box3().setFromObject(root))
    }
    seek(0, 0)
  }
  if (bounds.isEmpty()) throw Error('没有可见的模型面')
  const center = bounds.getCenter(new T.Vector3())
  const radius = Math.max(0.1, bounds.getSize(new T.Vector3()).length() / 2)
  const camera = new T.PerspectiveCamera(33, 1, radius * 0.001, radius * 100)
  const renderer = new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  renderer.domElement.setAttribute('aria-label', 'BBModel 三维视图')
  container.append(renderer.domElement)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.minDistance = radius * 0.16
  controls.maxDistance = radius * 20
  controls.addEventListener('change', () => {
    dirty = true
  })
  const grid = new T.GridHelper(radius * 4, 24, 0x8093ae, 0x8293aa)
  grid.position.set(center.x, bounds.min.y - 0.04, center.z)
  grid.material.transparent = true
  grid.material.opacity = 0.28
  scene.add(grid)
  function reset(front = false) {
    camera.position
      .copy(center)
      .add(
        new T.Vector3(front ? 0 : -0.55, front ? 0.03 : 0.28, -1)
          .normalize()
          .multiplyScalar((radius * 3.85) / Math.min(1, camera.aspect)),
      )
    controls.target.copy(center)
    controls.update()
    dirty = true
  }
  reset()
  const resize = new ResizeObserver(() => {
    const width = container.clientWidth,
      height = container.clientHeight
    if (!width || !height) return
    const old = Math.min(1, camera.aspect)
    camera.aspect = width / height
    camera.position
      .sub(controls.target)
      .multiplyScalar(old / Math.min(1, camera.aspect))
      .add(controls.target)
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    dirty = true
  })
  resize.observe(container)
  return {
    reset,
    seek,
    unsupported,
    get untextured() {
      return untextured
    },
    render() {
      if (dirty) {
        renderer.render(scene, camera)
        dirty = false
      }
    },
    options(wire: boolean, showGrid: boolean) {
      for (const mat of materials.values()) mat.wireframe = wire
      grid.visible = showGrid
      dirty = true
    },
    dispose() {
      disposed = true
      resize.disconnect()
      controls.dispose()
      grid.dispose()
      for (const geo of geometries) geo.dispose()
      for (const mat of materials.values()) mat.dispose()
      for (const tex of textures) tex.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
