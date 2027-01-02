import { useEffect, useRef, useState } from 'react'
import { Skeleton } from '@allin-assets/ui'

import { z } from 'zod'

const coordinate = z.tuple([z.number(), z.number(), z.number()])
const face = z.object({
  texture: z.coerce.number().int().nonnegative().nullish(),
  uv: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
})
const model = z.object({
  name: z.string().optional(),
  resolution: z
    .object({ width: z.number().positive().optional(), height: z.number().positive().optional() })
    .optional(),
  elements: z
    .array(
      z.object({
        from: coordinate.optional(),
        to: coordinate.optional(),
        faces: z.record(z.string(), face.nullable()).optional(),
      }),
    )
    .default([]),
  textures: z.array(z.object({ source: z.string().optional() })).default([]),
})
type Vec3 = z.infer<typeof coordinate>
type BbmodelDocument = z.infer<typeof model>
type BbmodelElement = BbmodelDocument['elements'][number]

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; doc: BbmodelDocument; images: Map<number, HTMLImageElement> }

const COS = Math.sqrt(3) / 2
const SIN = 0.5

/** 等距投影：x 向右下、z 向左下、y 向上 */
function projectPoint(x: number, y: number, z: number): [number, number] {
  return [(x - z) * COS, (x + z) * SIN - y]
}

/** 三个可见面的四角（[p0, p1, p2, p3]，p2 = p1 + p3 - p0） */
const FACE_CORNERS: Record<string, (min: Vec3, max: Vec3) => [Vec3, Vec3, Vec3, Vec3]> = {
  up: (min, max) => {
    const [x1, , z1] = min
    const [x2, y2, z2] = max
    return [
      [x1, y2, z1],
      [x2, y2, z1],
      [x2, y2, z2],
      [x1, y2, z2],
    ]
  },
  south: (min, max) => {
    const [x1, y1] = min
    const [x2, y2, z2] = max
    return [
      [x1, y1, z2],
      [x2, y1, z2],
      [x2, y2, z2],
      [x1, y2, z2],
    ]
  },
  east: (min, max) => {
    const [, y1, z1] = min
    const [x2, y2, z2] = max
    return [
      [x2, y1, z1],
      [x2, y1, z2],
      [x2, y2, z2],
      [x2, y2, z1],
    ]
  },
}

function drawModel(
  canvas: HTMLCanvasElement,
  doc: BbmodelDocument,
  images: Map<number, HTMLImageElement>,
) {
  const width = 800
  const height = 480
  const dpr = 2
  canvas.width = width * dpr
  canvas.height = height * dpr
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const elements = (doc.elements ?? []).filter(
    (el): el is BbmodelElement & { from: Vec3; to: Vec3 } =>
      Array.isArray(el.from) && Array.isArray(el.to),
  )
  if (elements.length === 0) return

  // 包围盒（投影后）
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const el of elements) {
    const bounds = [
      [el.from[0], el.to[0]],
      [el.from[1], el.to[1]],
      [el.from[2], el.to[2]],
    ]
    for (const x of bounds[0]!) {
      for (const y of bounds[1]!) {
        for (const z of bounds[2]!) {
          const [px, py] = projectPoint(x, y, z)
          minX = Math.min(minX, px)
          maxX = Math.max(maxX, px)
          minY = Math.min(minY, py)
          maxY = Math.max(maxY, py)
        }
      }
    }
  }
  const pad = 28
  const scale = Math.min(
    (width - pad * 2) / Math.max(maxX - minX, 0.001),
    (height - pad * 2) / Math.max(maxY - minY, 0.001),
  )
  const offsetX = width / 2 - ((minX + maxX) / 2) * scale
  const offsetY = height / 2 - ((minY + maxY) / 2) * scale
  const toScreen = (x: number, y: number, z: number): [number, number] => {
    const [px, py] = projectPoint(x, y, z)
    return [px * scale + offsetX, py * scale + offsetY]
  }

  const depth = (el: BbmodelElement & { from: Vec3; to: Vec3 }) =>
    (el.from[0] + el.to[0]) / 2 + (el.from[2] + el.to[2]) / 2 + (el.from[1] + el.to[1]) / 2
  const sorted = [...elements].sort((a, b) => depth(a) - depth(b))

  const resW = doc.resolution?.width ?? 16
  const resH = doc.resolution?.height ?? 16

  for (const el of sorted) {
    const min: Vec3 = [
      Math.min(el.from[0], el.to[0]),
      Math.min(el.from[1], el.to[1]),
      Math.min(el.from[2], el.to[2]),
    ]
    const max: Vec3 = [
      Math.max(el.from[0], el.to[0]),
      Math.max(el.from[1], el.to[1]),
      Math.max(el.from[2], el.to[2]),
    ]
    for (const faceKey of ['up', 'south', 'east']) {
      const face = el.faces?.[faceKey]
      if (face === null) continue
      const corners = FACE_CORNERS[faceKey]!(min, max)
      const points = corners.map(([x, y, z]) => toScreen(x, y, z))
      const image = face?.texture != null ? images.get(face.texture) : undefined

      if (face && image) {
        const uv = face.uv
        const sx = uv ? (uv[0] / resW) * image.width : 0
        const sy = uv ? (uv[1] / resH) * image.height : 0
        const sw = uv ? ((uv[2] - uv[0]) / resW) * image.width : image.width
        const sh = uv ? ((uv[3] - uv[1]) / resH) * image.height : image.height
        if (sw !== 0 && sh !== 0) {
          const [p0, p1, , p3] = points as [
            [number, number],
            [number, number],
            [number, number],
            [number, number],
          ]
          ctx.save()
          ctx.imageSmoothingEnabled = false
          ctx.transform(p1[0] - p0[0], p1[1] - p0[1], p3[0] - p0[0], p3[1] - p0[1], p0[0], p0[1])
          if (sw < 0) {
            ctx.translate(1, 0)
            ctx.scale(-1, 1)
          }
          if (sh < 0) {
            ctx.translate(0, 1)
            ctx.scale(1, -1)
          }
          ctx.drawImage(image, sx, sy, sw, sh, 0, 0, 1, 1)
          ctx.restore()
          continue
        }
      }

      // 无贴图：用淡紫色占位
      ctx.beginPath()
      ctx.moveTo(points[0]![0], points[0]![1])
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]![0], points[i]![1])
      ctx.closePath()
      ctx.fillStyle = faceKey === 'up' ? '#c4b5fd' : faceKey === 'south' ? '#8b7aca' : '#615591'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
}

/** bbmodel（Blockbench）等距简化预览：解析 JSON → canvas 绘制可见面 */
export function FlatModelPreview({ url }: { url: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })
    void (async () => {
      try {
        const res = await fetch(url, { credentials: 'include' })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const parsed = model.safeParse(await res.json())
        if (!parsed.success) throw new Error('模型坐标、材质或贴图尺寸无效')
        const doc = parsed.data
        doc.elements = doc.elements.filter((item) => item.from && item.to)
        const images = new Map<number, HTMLImageElement>()
        const textures = doc.textures ?? []
        for (let index = 0; index < textures.length; index++) {
          if (cancelled) return
          const source = textures[index]?.source
          if (!source || !source.startsWith('data:image/')) continue
          const image = new Image()
          image.src = source
          try {
            await image.decode()
          } catch {
            // 忽略损坏贴图
          }
          if (image.naturalWidth > 0) images.set(index, image)
        }
        if (!cancelled) setState({ status: 'ready', doc, images })
      } catch (error) {
        if (!cancelled) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [url])

  useEffect(() => {
    if (state.status !== 'ready') return
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      drawModel(canvas, state.doc, state.images)
    } catch {
      setState({ status: 'error', message: '无法绘制模型，请检查贴图和面数据' })
    }
  }, [state])

  if (state.status === 'loading') return <Skeleton className="h-[320px] w-full rounded-lg" />
  if (state.status === 'error') {
    return (
      <div className="flex h-[200px] w-full items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
        无法解析 bbmodel：{state.message}
      </div>
    )
  }

  const elementCount = state.doc.elements?.length ?? 0
  const textureCount = state.doc.textures?.length ?? 0
  if (elementCount === 0) {
    return (
      <div className="flex h-[200px] w-full items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
        模型里没有可渲染的立方体元素
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="overflow-hidden rounded-lg border bg-[radial-gradient(circle_at_50%_35%,rgba(139,92,246,0.16),transparent_65%)]">
        <canvas ref={canvasRef} className="block h-auto w-full" aria-label="bbmodel 静态预览" />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
        <span>{state.doc.name ?? '未命名模型'}</span>
        <span>· {elementCount} 个组件</span>
        <span>· {textureCount} 张贴图</span>
        <span>· 简化等距预览（不含旋转 / 动画）</span>
      </div>
    </div>
  )
}
