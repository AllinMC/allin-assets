import { useModelJson } from '@/lib/model-json'
import { BlockbenchFiles } from './blockbench-files'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Archive, Braces, Download, FlipHorizontal2, RotateCw, Undo2, ScanEye } from 'lucide-react'
import { toast } from 'sonner'
import { objectUrl, type TreeEntry } from '@allin-assets/api-client'
import { isTextPath, previewKind } from '@/lib/format'
import { staging, useStagingState, type StagedAsset } from '@/lib/staging'
import { DraftStatus } from './draft-status'
import { AudioPreview } from './audio-preview'
import { usePanelVisible } from './workbench'

const RigEditor = lazy(() => import('./rig-editor'))
type Save = (path: string, file: Blob) => void
function Picture({ url, path, save }: { url: string; path: string; save: Save }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [angle, rotate] = useState(0)
  const [flipped, flip] = useState(false)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let dead = false
    const img = new Image()
    img.onload = () => {
      const c = canvas.current
      if (dead || !c) return
      const { naturalWidth: w, naturalHeight: h } = img
      if (w * h > 16777216) {
        setError('图片过大，请在本地编辑')
        return
      }
      c.width = angle % 2 ? h : w
      c.height = angle % 2 ? w : h
      const ctx = c.getContext('2d')!
      ctx.translate(c.width / 2, c.height / 2)
      ctx.scale(flipped ? -1 : 1, 1)
      ctx.rotate((angle * Math.PI) / 2)
      ctx.drawImage(img, -w / 2, -h / 2)
      setReady(true)
    }
    img.onerror = () => {
      if (!dead) setError('图片无法解码')
    }
    img.src = url
    return () => {
      dead = true
    }
  }, [angle, flipped, url])
  if (error)
    return (
      <div className="studio-error" role="alert">
        {error}
      </div>
    )
  return (
    <div className="studio-content">
      <div className="studio-row studio-bar">
        <button
          onClick={() => {
            setReady(false)
            rotate((angle + 1) % 4)
          }}
        >
          <RotateCw />
          旋转 90°
        </button>
        <button
          aria-pressed={flipped}
          onClick={() => {
            setReady(false)
            flip(!flipped)
          }}
        >
          <FlipHorizontal2 />
          水平翻转
        </button>
        <button
          onClick={() => {
            rotate(0)
            flip(false)
          }}
        >
          <Undo2 />
          重置
        </button>
        <button
          className="studio-primary"
          disabled={!ready}
          onClick={() =>
            canvas.current?.toBlob(
              (blob) =>
                blob
                  ? save(path.replace(/\.[^.]+$/, '.edited.png'), blob)
                  : toast.error('无法生成图片'),
              'image/png',
            )
          }
        >
          暂存 PNG 副本
        </button>
      </div>
      <div className="studio-picture">
        <canvas ref={canvas} />
      </div>
    </div>
  )
}

function TextEditor({
  url,
  path,
  save,
  initial,
  model,
}: {
  url: string
  path: string
  save: Save
  initial?: File
  model: boolean
}) {
  const [text, setText] = useState('')
  const [saved, setSaved] = useState<string>()
  const [error, setError] = useState('')
  const [file] = useState(initial)
  const json = /\.(json|bbmodel|mcmeta)$/i.test(path)
  useEffect(() => {
    const ctrl = new AbortController()
    async function load() {
      const res = file ? new Response(file) : await fetch(url, { signal: ctrl.signal })
      if (!res.ok) throw Error('读取失败')
      const doc = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        await res.arrayBuffer(),
      )
      if (ctrl.signal.aborted) return
      setText(doc)
      setSaved(doc)
    }
    void load().catch(() => {
      if (!ctrl.signal.aborted) setError('读取失败，仅支持 UTF-8 文本')
    })
    return () => ctrl.abort()
  }, [url, file])
  function commit() {
    try {
      if (json) {
        const data = JSON.parse(text.replace(/^\uFEFF/, ''))
        if (model && !Array.isArray(data?.elements)) throw Error('模型缺少 elements')
      }
      save(path, new Blob([text], { type: 'text/plain;charset=utf-8' }))
      setSaved(text)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  useEffect(() => {
    if (saved === undefined || saved === text) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [text, saved])
  const sync = useRef(commit)
  sync.current = commit
  useEffect(() => {
    if (!model || saved === undefined || saved === text) return
    const id = setTimeout(() => sync.current(), 800)
    return () => clearTimeout(id)
  }, [model, saved, text])
  if (saved === undefined) return <div className="studio-hint">{error || '读取中…'}</div>
  return (
    <div className="studio-content" data-unsaved={saved !== text}>
      <div className="studio-row studio-bar">
        <span>{text === saved ? '无待保存改动' : '● 未暂存'}</span>
        {json && (
          <button
            onClick={() => {
              try {
                setText(JSON.stringify(JSON.parse(text), null, 2) + '\n')
                setError('')
              } catch (e) {
                setError((e as Error).message)
              }
            }}
          >
            <Braces />
            格式化
          </button>
        )}
        <button
          onClick={() => {
            setText(saved)
            setError('')
          }}
          disabled={text === saved}
        >
          <Undo2 />
          撤销更改
        </button>
        <button className="studio-primary" onClick={commit} disabled={text === saved}>
          保存到暂存区
        </button>
      </div>
      {error && (
        <div role="alert" className="studio-hint studio-invalid">
          {error}
        </div>
      )}
      <textarea
        className="studio-source"
        spellCheck={false}
        value={text}
        aria-label="编辑源文件"
        onChange={(e) => {
          setText(e.target.value)
          setError('')
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault()
            if (text !== saved) commit()
          }
        }}
      />
      <div className="studio-hint">
        UTF-8 · {text.split('\n').length} 行 · Ctrl S 暂存 ·
        暂存后自动同步到个人账号，合并审批后更新主线。
      </div>
    </div>
  )
}

export function AssetEditor({
  org,
  repo,
  entry,
  writable,
  startEditing = false,
  children,
}: {
  org: string
  repo: string
  entry: TreeEntry
  startEditing?: boolean
  writable: boolean
  children: ReactNode
}) {
  const { path, sha256 } = entry
  const [params] = useSearchParams()
  const readOnly =
    !writable ||
    params.has('rev') ||
    params.has('commit') ||
    ['review', 'git'].includes(params.get('view') ?? '')
  const json = useModelJson(org, repo, entry)
  const kind = previewKind(path, json.model)
  const isText = isTextPath(path) || kind === 'model'
  const picture = /\.(png|jpe?g|webp|bmp)$/i.test(path)
  const container = useRef<HTMLDivElement>(null)
  const [intent, setVisual] = useState(startEditing)
  const visual = intent && kind === 'model'
  const [generation, reset] = useState(0)
  const [editing, setEditing] = useState(false)
  const [opened, setOpened] = useState(false)
  const [last, setLast] = useState('')
  const state = useStagingState()
  const visible = usePanelVisible()
  const url = objectUrl(org, repo, sha256)
  const current = state.batches
    .find((b) => b.id === state.activeBatchId)
    ?.rows.find((r) => r.path === path)
  const expected = useRef<File | undefined>(current?.file)
  const save: Save = (target, blob) => {
    if (kind === 'model' && expected.current !== current?.file)
      throw Error('暂存模型已变动，请下载当前模型后重新打开')
    if (readOnly) throw Error('此视图只读')
    const file = new File([blob], target.split('/').pop()!, { type: blob.type })
    staging.edit(org + '/' + repo, target, file, target === path ? sha256 : null, json.model)
    if (kind === 'model') expected.current = file
    setLast(target)
    if (kind !== 'model') toast.success('已加入暂存区，提交审批后才会更新主线')
  }
  const copy = (blob: Blob) => {
    try {
      save(path.replace(/\.[^.]+$/, '.clip.wav'), blob)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  if (json.loading) return <div className="studio-loading">正在识别工程…</div>
  const editAllowed = !readOnly && (picture || (isText && entry.size <= 8 * 1024 ** 2))
  return (
    <div className="studio-editor" ref={container}>
      <div className="studio-row studio-bar">
        <span className="studio-filename" title={path}>
          {path}
        </span>
        {readOnly && <span>只读</span>}
        {kind === 'model' && (
          <BlockbenchFiles
            path={path}
            url={url}
            current={readOnly ? json.blob : (current?.file ?? json.blob)}
            disabled={opened && editing && !readOnly}
            replace={
              readOnly
                ? undefined
                : (blob) => {
                    if (container.current?.querySelector('[data-unsaved=true]'))
                      throw Error('请先处理未保存的修改')
                    save(path, blob)
                    setOpened(false)
                    setEditing(false)
                    setVisual(true)
                    reset((n) => n + 1)
                  }
            }
          />
        )}
        {kind === 'model' && !readOnly && (
          <button
            aria-pressed={visual}
            onClick={() => {
              const el = container.current?.querySelector('[data-unsaved=true]')
              if (el && !window.confirm('切换编辑模式将丢弃未暂存的修改，确认继续？')) return
              expected.current = current?.file
              setOpened(false)
              setEditing(false)
              setVisual(!visual)
            }}
          >
            {visual ? '退出可视化' : '可视化编辑'}
          </button>
        )}
        {editAllowed && !visual && (
          <button
            aria-pressed={editing}
            onClick={() => {
              setOpened(true)
              setEditing(!editing)
            }}
          >
            {editing ? (
              <>
                <ScanEye />
                预览原件
              </>
            ) : (
              <>
                <Braces />
                {picture ? '编辑图片' : '编辑源码'}
              </>
            )}
          </button>
        )}
        <a
          className="studio-button"
          aria-label="下载原件"
          title="下载原件"
          href={url}
          download={path.split('/').pop()}
        >
          <Download />
        </a>
        {!readOnly && (
          <Link to={'/' + org + '/' + repo + '/staging'} className="studio-button">
            <Archive />
            暂存区
          </Link>
        )}
      </div>
      {last && state.batches.some((b) => b.rows.some((r) => r.path === last)) && (
        <div className="studio-hint studio-saved">
          已暂存 · {last} <DraftStatus />
        </div>
      )}
      {opened && (
        <div hidden={!editing || readOnly} className="studio-mode">
          {picture ? (
            <Picture
              url={url}
              path={path}
              save={(name, blob) => {
                try {
                  save(name, blob)
                } catch (e) {
                  toast.error((e as Error).message)
                }
              }}
            />
          ) : (
            <TextEditor
              model={kind === 'model'}
              url={url}
              path={path}
              initial={current?.file}
              save={save}
            />
          )}
        </div>
      )}
      {visual && (
        <div className="studio-mode" hidden={readOnly}>
          <Suspense fallback={<div className="studio-loading">加载模型编辑器…</div>}>
            <RigEditor
              key={generation}
              url={url}
              initial={current?.file}
              name={path.split('/').pop()!}
              save={(blob) => save(path, blob)}
            />
          </Suspense>
        </div>
      )}
      {(!editing || readOnly) &&
        (!visual || readOnly) &&
        (kind === 'audio' ? (
          <AudioPreview url={url} save={readOnly ? undefined : copy} />
        ) : (
          visible && children
        ))}
    </div>
  )
}

export function StagedRig({ row, scope }: { row: StagedAsset; scope: string }) {
  const expected = useRef(row.file)
  const [initial, open] = useState({ file: row.file, generation: 0 })
  const [current, setCurrent] = useState(row.file)
  function update(blob: Blob) {
    const file = new File([blob], row.file.name, { type: 'application/json' })
    staging.replaceFile(scope, row.id, file, expected.current)
    expected.current = file
    setCurrent(file)
    return file
  }
  return (
    <div className="studio-editor">
      <div className="studio-row studio-bar">
        <DraftStatus />
        <BlockbenchFiles
          path={row.path}
          current={current}
          replace={(blob) => open({ file: update(blob), generation: initial.generation + 1 })}
        />
      </div>
      <Suspense fallback={<div className="studio-loading">加载编辑器…</div>}>
        <RigEditor
          key={initial.generation}
          url=""
          initial={initial.file}
          name={row.file.name}
          save={update}
        />
      </Suspense>
    </div>
  )
}
