import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Grid2X2, RotateCcw, Pause, Play, Box, Repeat2 } from 'lucide-react'
import { usePanelVisible } from './studio/workbench'
import type { buildScene, ModelInfo } from './studio/model-scene'
const Flat = lazy(() =>
  import('./studio/flat-model').then((m) => ({ default: m.FlatModelPreview })),
)

let webglSupport: boolean | undefined
function canRender3D() {
  if (webglSupport !== undefined) return webglSupport
  const gl = document.createElement('canvas').getContext('webgl2')
  webglSupport = !!gl
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return webglSupport
}
export function BbmodelPreview({ url }: { url: string }) {
  return <Viewer key={url} url={url} />
}
function Viewer({ url }: { url: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<ModelInfo>()
  const [problem, setProblem] = useState('')
  const [fallback, setFallback] = useState(false)
  const [clip, setClip] = useState(0)
  const [playing, play] = useState(false)
  const [loop, setLoop] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [wire, setWire] = useState(false)
  const [grid, setGrid] = useState(true)
  const [time, setTime] = useState(0)
  const position = useRef(0)
  const visible = usePanelVisible()
  const view = useRef<ReturnType<typeof buildScene> | null>(null)
  const duration = doc?.clips[clip]?.length ?? 0
  const seek = (t: number) => {
    position.current = t
    setTime(t)
    view.current?.seek(clip, t)
  }
  useEffect(() => {
    if (!visible) return
    let closed = false
    const abort = new AbortController()
    async function load() {
      const [module, res] = await Promise.all([
        import('./studio/model-scene'),
        fetch(url, { credentials: 'include', signal: abort.signal }),
      ])
      if (!res.ok) throw Error('读取失败 ' + res.status)
      const model = module.parseModel(await res.json())
      if (closed || !host.current) return
      if (model.meshes && model.clips.length && position.current === 0) {
        position.current = model.clips[0]!.length * 0.45
        setTime(position.current)
      }
      setDoc(model)
      if (!canRender3D()) {
        setFallback(true)
        return
      }
      view.current = module.buildScene(host.current, model)
    }
    void load().catch((e) => {
      if (!closed) setProblem((e as Error).message)
    })
    return () => {
      closed = true
      abort.abort()
      view.current?.dispose()
      view.current = null
    }
  }, [url, visible])
  useEffect(() => {
    if (!visible || !doc || fallback) return
    let raf = 0,
      prev = performance.now(),
      last = 0
    view.current?.options(wire, grid)
    view.current?.seek(clip, position.current)
    const tick = (now: number) => {
      if (playing && duration) {
        const next = position.current + Math.min(0.15, (now - prev) / 1000) * speed
        position.current = next >= duration ? (loop ? next % duration : duration) : next
        if (next >= duration && !loop) {
          play(false)
          setTime(duration)
        }
        view.current?.seek(clip, position.current)
        if (now - last >= 65) {
          setTime(position.current)
          last = now
        }
      }
      prev = now
      view.current?.render()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [clip, speed, duration, doc, playing, loop, wire, grid, visible, fallback])
  if (problem)
    return (
      <div className="studio-error" role="alert">
        无法解析 bbmodel：{problem}
      </div>
    )
  if (fallback)
    return (
      <Suspense fallback={null}>
        <div>
          <p className="studio-hint">WebGL 2 不可用，显示静态预览</p>
          <Flat url={url} />
        </div>
      </Suspense>
    )
  return (
    <div className="studio-model">
      <div className="studio-view" ref={host}>
        {!doc ? (
          <span className="studio-loading">加载三维模型…</span>
        ) : (
          <div className="studio-corner">3D · {doc.elements.length} 个组件</div>
        )}
        <div className="studio-tools">
          <button aria-label="正视图" title="正视图" onClick={() => view.current?.reset(true)}>
            正面
          </button>
          <button
            aria-label="显示网格"
            title="网格"
            aria-pressed={grid}
            onClick={() => setGrid(!grid)}
          >
            <Grid2X2 />
          </button>
          <button
            aria-label="线框模式"
            title="线框"
            aria-pressed={wire}
            onClick={() => setWire(!wire)}
          >
            <Box />
          </button>
          <button aria-label="重置视角" title="重置视角" onClick={() => view.current?.reset()}>
            <RotateCcw />
          </button>
        </div>
      </div>
      {!!doc?.clips.length && (
        <div className="studio-playback">
          <div className="studio-row">
            <button
              className="studio-primary"
              disabled={!duration}
              aria-label={playing ? '暂停动画' : '播放动画'}
              onClick={() => {
                if (time >= duration) seek(0)
                play(!playing)
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <select
              aria-label="动画片段"
              value={clip}
              onChange={(e) => {
                play(false)
                setClip(Number(e.target.value))
                seek(0)
              }}
            >
              {doc?.clips.map((a, i) => (
                <option key={i} value={i}>
                  {a.name}
                </option>
              ))}
            </select>
            <Speed value={speed} set={setSpeed} />
            <button
              title="循环播放"
              aria-label="循环动画"
              aria-pressed={loop}
              onClick={() => setLoop(!loop)}
            >
              <Repeat2 />
            </button>
          </div>
          <div className="studio-row">
            <input
              aria-label="动画进度"
              disabled={!duration}
              type="range"
              min="0"
              max={duration}
              step=".001"
              value={time}
              onChange={(e) => {
                play(false)
                seek(Number(e.target.value))
              }}
            />
            <output>
              {duration ? time.toFixed(2) + ' / ' + duration.toFixed(2) + 's' : '静态姿态'}
            </output>
          </div>
        </div>
      )}
      <div className="studio-hint">
        左键旋转 · 右键平移 · 滚轮缩放{doc?.meshes ? ' · ' + doc.meshes + ' 个网格' : ''}
        {view.current?.unsupported ? ' · 已忽略表达式' : ''}
        {view.current?.untextured ? ' · 部分材质未内嵌' : ''}
      </div>
    </div>
  )
}

export function Speed({ value, set }: { value: number; set: (n: number) => void }) {
  return (
    <select aria-label="播放速度" value={value} onChange={(e) => set(Number(e.target.value))}>
      {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
        <option key={n} value={n}>
          {n}×
        </option>
      ))}
    </select>
  )
}
