import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Bone,
  ChevronRight,
  ChevronDown,
  Diamond,
  Move3D,
  Rotate3D,
  Scaling,
  Undo2,
  Redo2,
  Pause,
  Play,
  Repeat2,
  Trash2,
  Plus,
  Grid2X2,
  RotateCcw,
  Save,
  Search,
  Download,
} from 'lucide-react'
import { toast } from 'sonner'
import { buildScene, parseModel, type ModelInfo } from './model-scene'
import {
  type Change,
  type Channel,
  type Vec,
  type Key,
  joints,
  framesFor,
  readValue,
  editable,
  putFrame,
  moveFrame,
  patch,
  sameTime,
  axes,
  translateJoint,
  serializeModel,
} from './rig'
import { evaluate } from './rig-pose'
import { Speed } from '../bbmodel-preview'
import { usePanelVisible } from './workbench'
import './rig.css'

const labels = { position: '位移', rotation: '旋转', scale: '缩放' }
const channels: Channel[] = ['position', 'rotation', 'scale']
const icons = { position: Move3D, rotation: Rotate3D, scale: Scaling }
const round = (n: number) => Number(n.toFixed(4))
type Session = { doc: ModelInfo; source: Record<string, unknown> }
type Props = { url: string; initial?: File; name: string; save: (file: Blob) => void }

export default function RigEditor(props: Props) {
  const [initial] = useState(props.initial)
  const [session, setSession] = useState<Session>()
  const [error, setError] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    void (async () => {
      const res = initial ? new Response(initial) : await fetch(props.url, { signal: ctrl.signal })
      if (!res.ok) throw Error('无法加载原件')
      const source = await res.json()
      const doc = parseModel(source)
      if (!ctrl.signal.aborted) setSession({ source, doc })
    })().catch((e) => {
      if (!ctrl.signal.aborted) setError(e.message)
    })
    return () => ctrl.abort()
  }, [props.url, initial])
  if (error)
    return (
      <p role="alert" className="studio-error">
        {error}
      </p>
    )
  if (!session) return <div className="studio-loading">读取骨骼与动画…</div>
  return <Workspace session={session} {...props} />
}

function Scalar({
  value,
  onChange,
  label,
  step = 1,
  disabled = false,
}: {
  value: number
  onChange: (n: number) => void
  label: string
  step?: number
  disabled?: boolean
}) {
  const [entry, set] = useState(String(round(value)))
  useLayoutEffect(() => set(String(round(value))), [value])
  return (
    <input
      aria-label={label}
      type="number"
      step={step}
      value={entry}
      disabled={disabled}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          set(String(round(value)))
        }
      }}
      onBlur={() => {
        const n = Number(entry)
        set(String(round(value)))
        if (entry.trim() && Number.isFinite(n) && round(n) !== round(value)) onChange(n)
      }}
    />
  )
}

function Workspace({ session: { source, doc }, save, name }: Props & { session: Session }) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<ReturnType<typeof buildScene> | null>(null)
  const visible = usePanelVisible()
  const bones = useMemo(() => joints(doc), [doc])
  const [id, select] = useState(
    () => bones.find((b) => b.node.name?.toLowerCase() === 'head')?.id ?? bones[0]?.id ?? '',
  )
  const [query, search] = useState('')
  const [collapsed, collapse] = useState<string[]>([])
  const [active, setActive] = useState(0)
  const [mode, setMode] = useState<'rest' | 'animation'>('rest')
  const [channel, setChannel] = useState<Channel>('rotation')
  const [playing, play] = useState(false)
  const [loop, setLoop] = useState(true)
  const [grid, setGrid] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [time, setTime] = useState(0)
  const [problem, setProblem] = useState('')
  const [message, setMessage] = useState('')
  const [revision, refresh] = useState(0)
  const history = useRef<{ back: Change[]; forward: Change[]; saved: Change | undefined }>({
    back: [],
    forward: [],
    saved: undefined,
  })
  const { back, forward, saved } = history.current
  const dirty = back.at(-1) !== saved
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const clip = doc.clips[active]
  const bone = bones.find((b) => b.id === id)
  const anim = mode === 'animation' && !!clip
  const frames = framesFor(clip, id, channel)
  const selected = frames.find((f) => sameTime(f.time, time))
  const track = clip?.animators?.[id]
  const locked =
    anim && (!editable(selected) || !!track?.quaternion_interpolation || !!track?.rotation_global)
  const disabled = playing || locked || !bone
  const rest = bone?.node.rotation ?? [0, 0, 0]
  const value: Vec = anim
    ? evaluate(doc, clip, id, channel, time)
    : channel === 'position'
      ? (bone?.node.origin ?? [0, 0, 0])
      : rest
  const duration = clip?.length ?? 0
  const cursor = useRef(0)
  function seek(t: number) {
    const n = Math.min(duration, Math.max(0, t))
    play(false)
    cursor.current = n
    setTime(n)
  }
  function choose(key: string) {
    select(key)
    play(false)
    setMessage('')
  }
  function record(action: Change) {
    action.apply()
    back.push(action)
    if (back.length > 80) back.shift()
    forward.length = 0
    setMessage('')
    refresh((v) => v + 1)
  }
  function undo(redo = false) {
    play(false)
    const action = (redo ? forward : back).pop()
    if (!action) return
    if (redo) {
      action.apply()
      back.push(action)
    } else {
      action.undo()
      forward.push(action)
    }
    setMessage('')
    refresh((v) => v + 1)
  }
  function update(v: Vec, interpolation?: string) {
    if (!bone || disabled) return
    try {
      if (!v.every((n) => Number.isFinite(n) && Math.abs(n) < 100000))
        throw Error('数值超出预览范围')
      if (anim) {
        const next = putFrame(doc, clip, bone, channel, time, v, interpolation)
        record(patch(clip, 'animators', { ...clip.animators, [id]: next }))
      } else if (channel === 'rotation') record(patch(bone.node, 'rotation', v))
      else {
        const delta = v.map((n, i) => n - (bone.node.origin?.[i] ?? 0)) as Vec
        record(translateJoint(doc, bone, delta))
      }
    } catch (e) {
      setMessage((e as Error).message)
      refresh((r) => r + 1)
    }
  }
  function reposition(key: Key, t: number | null) {
    if (!clip || !editable(key) || locked) return
    try {
      record(patch(clip, 'animators', { ...clip.animators, [id]: moveFrame(clip, id, key, t) }))
      if (t !== null) seek(t)
    } catch (e) {
      setMessage((e as Error).message)
    }
  }
  function commit() {
    try {
      const blob = new Blob([serializeModel(source)], { type: 'application/json' })
      save(blob)
      history.current.saved = back.at(-1)
      refresh((v) => v + 1)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  // 变更和撤销都写入暂存。播放进度、选择和相机移动不会触发保存。
  const autosave = useRef(commit)
  autosave.current = commit
  useLayoutEffect(() => {
    if (dirty) autosave.current()
  }, [revision, dirty])
  function download() {
    const href = URL.createObjectURL(
      new Blob([serializeModel(source)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.download = name
    link.href = href
    link.click()
    setTimeout(() => URL.revokeObjectURL(href), 6000)
  }
  const handler = useRef<(v: Vec) => void>(() => {})
  handler.current = (v) => {
    if (channel === 'rotation' && anim) v = v.map((x, i) => round(x - rest[i]!)) as Vec
    if (channel === 'position' && !anim) v = v.map((x, i) => round(x + value[i]!)) as Vec
    update(v)
  }
  useLayoutEffect(() => {
    if (!host.current || !visible) return
    try {
      const view = buildScene(host.current, doc)
      scene.current = view
      return () => {
        view.dispose()
        scene.current = null
      }
    } catch (e) {
      setProblem((e as Error).message)
    }
  }, [doc, visible])
  useLayoutEffect(() => {
    const view = scene.current
    if (!view || !visible) return
    view.options(false, grid)
    view.seek(anim ? active : -1, cursor.current)
    view.edit(id, channel, disabled ? undefined : (v) => handler.current(v), (key) => {
      choose(key)
      search('')
      collapse([])
    })
    view.render()
  }, [visible, anim, active, channel, id, disabled, revision, grid, playing, time])
  useEffect(() => {
    if (!visible) {
      play(false)
      return
    }
    let prev = performance.now(),
      last = 0,
      raf = 0
    function tick(now: number) {
      if (playing && anim && duration > 0) {
        const t = cursor.current + Math.min(0.2, (now - prev) / 1000) * speed
        cursor.current = t >= duration ? (loop ? t % duration : duration) : t
        if (!loop && t >= duration) play(false)
        if (now - last > 50 || t >= duration) {
          setTime(cursor.current)
          last = now
        }
        scene.current?.seek(active, cursor.current)
      }
      scene.current?.render()
      prev = now
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, loop, active, duration, visible, speed, anim])
  const parents = new Set(bones.map((b) => b.parent))
  const hidden = new Set<string>()
  const shown = bones.filter((j) => {
    if (query) return j.node.name?.toLowerCase().includes(query.toLowerCase())
    const inside = j.parent && hidden.has(j.parent)
    if (inside || collapsed.includes(j.id)) hidden.add(j.id)
    return !inside
  })
  useEffect(() => {
    host.current
      ?.closest('.rig')
      ?.querySelector('.rig-bones [aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [id])
  if (problem)
    return (
      <div className="studio-error">三维编辑器无法启动，请检查 WebGL 2 与模型格式。{problem}</div>
    )
  return (
    <div
      className="rig"
      data-unsaved={dirty}
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey)) return
        if (e.key.toLowerCase() === 's') {
          e.preventDefault()
          if (e.target instanceof HTMLInputElement) e.target.blur()
          commit()
        }
        if (e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement)) {
          e.preventDefault()
          undo(e.shiftKey)
        }
      }}
    >
      <div className="rig-head">
        <button
          aria-pressed={!anim}
          onClick={() => {
            play(false)
            setMode('rest')
            if (channel === 'scale') setChannel('rotation')
          }}
        >
          <Bone />
          骨骼
        </button>
        <button
          aria-pressed={anim}
          disabled={!doc.clips.length}
          onClick={() => {
            setMode('animation')
            seek(0)
          }}
        >
          <Diamond />
          动画
        </button>
        <span className="rig-grow" />
        <button
          title="撤销"
          aria-label="撤销模型修改"
          disabled={!back.length}
          onClick={() => undo()}
        >
          <Undo2 />
        </button>
        <button
          title="重做"
          aria-label="重做模型修改"
          disabled={!forward.length}
          onClick={() => undo(true)}
        >
          <Redo2 />
        </button>
        <button title="下载编辑后的模型" aria-label="下载编辑模型" onClick={download}>
          <Download />
        </button>
        <button className="rig-save" onClick={commit} title="每次修改都会自动同步到个人暂存区">
          <Save />
          立即保存
        </button>
      </div>
      <div className="rig-body">
        <div className="rig-canvas" ref={host}>
          <div className="rig-cameras">
            {(
              [
                ['front', '正面'],
                ['back', '背面'],
                ['right', '右侧'],
                ['top', '顶视'],
              ] as const
            ).map(([side, label]) => (
              <button key={side} onClick={() => scene.current?.direction(side)}>
                {label}
              </button>
            ))}
            <button
              title="显示网格"
              aria-label="显示编辑网格"
              aria-pressed={grid}
              onClick={() => setGrid(!grid)}
            >
              <Grid2X2 />
            </button>
            <button
              title="重置视角"
              aria-label="重置编辑视角"
              onClick={() => scene.current?.reset()}
            >
              <RotateCcw />
            </button>
          </div>
          {!bones.length && (
            <span className="rig-empty">此模型没有骨骼分组，可在源码中添加分组。</span>
          )}
          <span className="rig-view-label">
            {bone?.node.name ?? '无分组'} · {anim ? clip.name : '基础姿态'} · BB{' '}
            {doc.meta?.format_version ?? '—'}
          </span>
        </div>
        <aside className="rig-inspector">
          <h3>
            骨骼层级 <small>{bones.length}</small>
          </h3>
          <label className="rig-filter">
            <Search />
            <input
              type="search"
              aria-label="筛选骨骼"
              placeholder="筛选骨骼"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="rig-bones">
            {shown.map((j) => {
              const parent = parents.has(j.id)
              return (
                <div
                  key={j.id}
                  style={{ paddingLeft: query ? 0 : Math.min(6, j.depth) * 10 }}
                  className={id === j.id ? 'selected' : ''}
                >
                  {parent ? (
                    <button
                      aria-label={'折叠 ' + j.node.name}
                      aria-expanded={!collapsed.includes(j.id)}
                      onClick={() =>
                        collapse((v) =>
                          v.includes(j.id) ? v.filter((x) => x !== j.id) : [...v, j.id],
                        )
                      }
                    >
                      {collapsed.includes(j.id) ? <ChevronRight /> : <ChevronDown />}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    aria-pressed={id === j.id}
                    title={j.node.name}
                    onClick={() => choose(j.id)}
                  >
                    <Bone />
                    <span>{j.node.name ?? j.id}</span>
                    {clip?.animators?.[j.id]?.keyframes?.length && anim ? <Diamond /> : null}
                  </button>
                </div>
              )
            })}
          </div>
          <div className="rig-props">
            <h3>
              {anim ? '关键帧' : '基础姿态'} · {bone?.node.name ?? '选择骨骼'}
            </h3>
            <div className="rig-channels">
              {channels
                .filter((c) => anim || c !== 'scale')
                .map((c) => {
                  const Icon = icons[c]
                  return (
                    <button
                      key={c}
                      aria-pressed={channel === c}
                      onClick={() => {
                        play(false)
                        setChannel(c)
                        setMessage('')
                      }}
                    >
                      <Icon />
                      {labels[c]}
                    </button>
                  )
                })}
            </div>
            {axes.map((a, i) => (
              <label className={'rig-field ' + a} key={id + channel + a}>
                <b>{a.toUpperCase()}</b>
                <input
                  type="range"
                  aria-label={'滑动 ' + a.toUpperCase()}
                  disabled={disabled}
                  min={channel === 'scale' ? 0 : channel === 'rotation' ? -180 : -48}
                  max={channel === 'scale' ? 3 : channel === 'rotation' ? 180 : 48}
                  step={channel === 'scale' ? 0.01 : 0.1}
                  value={value[i]}
                  onChange={(e) => {
                    const next = [...value] as Vec
                    next[i] = Number(e.target.value)
                    update(next)
                  }}
                />
                <Scalar
                  label={labels[channel] + ' ' + a.toUpperCase()}
                  value={value[i]!}
                  step={channel === 'scale' ? 0.05 : 1}
                  disabled={disabled}
                  onChange={(n) => {
                    const next = [...value] as Vec
                    next[i] = n
                    update(next)
                  }}
                />
              </label>
            ))}
            <p className="rig-tip">
              {message ||
                (locked
                  ? '表达式、双值帧或特殊旋转轨道只读'
                  : anim
                    ? '修改数值或拖动坐标轴，在当前时间写入关键帧。'
                    : '修改骨骼会带动子级。拖动画面中的坐标轴调整姿态。')}
            </p>
          </div>
        </aside>
      </div>
      {anim && (
        <div className="rig-timeline">
          <div className="rig-controls">
            <button
              disabled={!duration}
              aria-label={playing ? '暂停动作' : '播放动作'}
              onClick={() => {
                if (cursor.current >= duration) seek(0)
                play(!playing)
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <select
              aria-label="编辑动画片段"
              value={active}
              onChange={(e) => {
                setActive(Number(e.target.value))
                seek(0)
                setMessage('')
              }}
            >
              {doc.clips.map((c, i) => (
                <option key={i} value={i}>
                  {c.name}
                </option>
              ))}
            </select>
            <Speed value={speed} set={setSpeed} />
            <button aria-label="循环动作" aria-pressed={loop} onClick={() => setLoop(!loop)}>
              <Repeat2 />
            </button>
            <Scalar
              label="当前时间"
              step={0.05}
              value={time}
              onChange={seek}
              disabled={playing || !duration}
            />
            <span>{duration ? '/ ' + duration.toFixed(2) + 's' : '静态姿态'}</span>
            <span className="rig-grow" />
            <button disabled={disabled || !!selected} onClick={() => update(value)}>
              <Plus />
              插帧
            </button>
            <button
              disabled={disabled || !selected}
              onClick={() => selected && reposition(selected, null)}
            >
              <Trash2 />
              删帧
            </button>
          </div>
          <div className="rig-track">
            <input
              type="range"
              disabled={!duration}
              aria-label="定位关键帧时间"
              min={0}
              max={duration}
              step=".001"
              value={time}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <div className="rig-keyline">
              {frames.map((k, i) => (
                <button
                  key={k.uuid ?? i}
                  aria-label={'选择关键帧 ' + round(k.time)}
                  title={round(k.time) + 's'}
                  aria-pressed={selected === k}
                  style={{ left: (k.time / (duration || 1)) * 100 + '%' }}
                  onClick={() => seek(k.time)}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || !duration || locked || !editable(k)) return
                    const rect = e.currentTarget.parentElement!.getBoundingClientRect()
                    const start = e.clientX
                    const move = (ev: PointerEvent) => {
                      if (Math.abs(ev.clientX - start) > 4)
                        seek(((ev.clientX - rect.left) / rect.width) * duration)
                    }
                    const end = (ev: PointerEvent) => {
                      clear()
                      if (Math.abs(ev.clientX - start) > 4)
                        reposition(
                          k,
                          Math.max(
                            0,
                            Math.min(
                              duration,
                              round(((ev.clientX - rect.left) / rect.width) * duration),
                            ),
                          ),
                        )
                    }
                    const clear = () => {
                      window.removeEventListener('pointermove', move)
                      window.removeEventListener('pointerup', end)
                      window.removeEventListener('pointercancel', clear)
                    }
                    window.addEventListener('pointermove', move)
                    window.addEventListener('pointerup', end)
                    window.addEventListener('pointercancel', clear)
                  }}
                >
                  <Diamond />
                </button>
              ))}
              <i style={{ left: (time / (duration || 1)) * 100 + '%' }} />
            </div>
          </div>
          <div className="rig-controls">
            <small>
              {labels[channel]}轨道 · {frames.length} 帧
            </small>
            {selected && (
              <>
                <span>帧时间</span>
                <Scalar
                  label="移动关键帧到秒"
                  value={selected.time}
                  disabled={disabled || !duration}
                  step={0.05}
                  onChange={(n) => reposition(selected, n)}
                />
                <select
                  value={selected.interpolation ?? 'linear'}
                  aria-label="插值方式"
                  disabled={disabled}
                  onChange={(e) => update(readValue(doc, channel, selected), e.target.value)}
                >
                  <option value="linear">线性</option>
                  <option value="step">阶梯</option>
                  <option value="catmullrom">平滑</option>
                  {selected.interpolation === 'bezier' && <option value="bezier">贝塞尔</option>}
                </select>
              </>
            )}
            <span className="rig-grow" />
            <small>{dirty ? '● 未保存' : '自动暂存'}</small>
          </div>
        </div>
      )}
    </div>
  )
}
