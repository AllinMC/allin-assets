import { useQueryClient } from '@tanstack/react-query'
import { useModelJson, usePreviewUrl } from '@/lib/model-json'
import { AudioPreview } from '../studio/audio-preview'
import { FontPreview } from '../studio/font-preview'
import { useEffect, useState } from 'react'
import { Box, File as FileIcon, FileText, Music } from 'lucide-react'
import { objectUrl, type TreeEntry } from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'
import { isHtmlPath, isTextPath, mimeForPath, previewKind } from '@/lib/format'
import { BbmodelPreview } from '@/components/bbmodel-preview'
import { HtmlSandboxFrame } from '@/components/repo/html-sandbox-frame'
import { ZoomableImagePreview } from '@/components/repo/zoomable-image-preview'

/** 拉取对象 Blob 并生成本地 URL（下载接口统一 octet-stream，按扩展名拼 MIME） */
function useBlobUrl(url: string, mime: string | null): string | null {
  const client = useQueryClient()
  const [result, setBlobUrl] = useState<{ key: string; src: string } | null>(null)
  useEffect(() => {
    if (!mime) return
    let cancelled = false
    let created: string | null = null
    setBlobUrl(null)
    void (async () => {
      try {
        const load = async () => {
          const res = await fetch(url, { credentials: 'include' })
          if (!res.ok) throw Error('HTTP ' + res.status)
          return new Blob([await res.arrayBuffer()], { type: mime })
        }
        // 缩略图与详情共用同一对象，临时 URL 仍随各自组件释放。
        const blob = mime.startsWith('image/')
          ? await client.fetchQuery({
              queryKey: ['thumbnail', url, mime],
              queryFn: load,
              staleTime: Infinity,
              gcTime: 60_000,
              retry: false,
            })
          : await load()
        if (cancelled) return
        created = URL.createObjectURL(blob)
        setBlobUrl({ key: url, src: created })
      } catch {
        // 加载失败则保持占位
      }
    })()
    return () => {
      cancelled = true
      if (created) URL.revokeObjectURL(created)
    }
  }, [client, url, mime])
  return result?.key === url ? result.src : null
}

/** 读取文本对象内容；超长文件只展示前若干行 */
function useObjectText(url: string, enabled: boolean): { text: string | null; truncated: boolean } {
  const [state, setState] = useState<{ text: string | null; truncated: boolean }>({
    text: null,
    truncated: false,
  })
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    setState({ text: null, truncated: false })
    void (async () => {
      try {
        const res = await fetch(url, { credentials: 'include' })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const buffer = await res.arrayBuffer()
        const slice = buffer.byteLength > 128 * 1024 ? buffer.slice(0, 128 * 1024) : buffer
        let text = new TextDecoder('utf-8', { fatal: false }).decode(slice)
        let truncated = slice.byteLength < buffer.byteLength
        const lines = text.split('\n')
        if (lines.length > 500) {
          text = lines.slice(0, 500).join('\n')
          truncated = true
        }
        if (!cancelled) setState({ text, truncated })
      } catch {
        // 读取失败时保持空内容
      }
    })()
    return () => {
      cancelled = true
    }
  }, [url, enabled])
  return state
}

function TextLines({ text, truncated }: { text: string | null; truncated: boolean }) {
  if (text === null) {
    return (
      <div className="ide-textview">
        <div className="ide-tline">
          <span className="ln" />
          <span className="tx ide-muted">正在读取文本…</span>
        </div>
      </div>
    )
  }
  const lines = text.split('\n')
  return (
    <div className="ide-textview">
      {lines.map((line, index) => (
        <div className="ide-tline" key={index}>
          <span className="ln">{index + 1}</span>
          <span className="tx">{line}</span>
        </div>
      ))}
      {truncated && (
        <div className="ide-tline">
          <span className="ln" />
          <span className="tx ide-muted">…（内容较长，仅展示前 500 行）</span>
        </div>
      )}
    </div>
  )
}

/** HTML 文件预览：默认渲染网页，也可切回源码；网页使用完整对象而不是截断文本 */
function HtmlWebPreview({
  href,
  path,
  compact = false,
}: {
  href: string
  path: string
  compact?: boolean
}) {
  const [mode, setMode] = useState<'render' | 'source'>('render')
  const blobUrl = useBlobUrl(href, mode === 'render' ? 'text/html' : null)
  const source = useObjectText(href, mode === 'source')

  return (
    <div className={cn('ide-html-preview', compact && 'compact')}>
      <div className="ide-html-toolbar" role="toolbar" aria-label="HTML 预览模式">
        <span className="ide-html-toolbar-label">HTML</span>
        <button
          type="button"
          className={cn('ide-html-mode', mode === 'render' && 'on')}
          aria-pressed={mode === 'render'}
          onClick={() => setMode('render')}
        >
          网页
        </button>
        <button
          type="button"
          className={cn('ide-html-mode', mode === 'source' && 'on')}
          aria-pressed={mode === 'source'}
          onClick={() => setMode('source')}
        >
          源码
        </button>
      </div>
      <div className="ide-html-stage">
        {mode === 'render' ? (
          blobUrl ? (
            <div className="ide-html-frame-wrap">
              <HtmlSandboxFrame src={blobUrl} title={`${path} 网页预览`} />
            </div>
          ) : (
            <div className="ide-preview-empty ide-muted">正在加载网页…</div>
          )
        ) : (
          <TextLines text={source.text} truncated={source.truncated} />
        )}
      </div>
    </div>
  )
}

/**
 * 资产文件预览（图片 / 音频 / bbmodel / HTML / 文本）。
 * compact=true 时用于提交对比的左右栏。
 */
export function FilePreview({
  org,
  repo,
  entry,
  compact = false,
}: {
  org: string
  repo: string
  entry: TreeEntry
  compact?: boolean
}) {
  const json = useModelJson(org, repo, entry)
  const cachedUrl = usePreviewUrl(json.blob)
  const kind = previewKind(entry.path, json.model)
  const href = objectUrl(org, repo, entry.sha256)
  const blobUrl = useBlobUrl(href, mimeForPath(entry.path))
  const isHtml = kind === 'other' && isHtmlPath(entry.path)
  const isText = kind === 'other' && isTextPath(entry.path) && !isHtml
  const textState = useObjectText(
    cachedUrl ?? href,
    isText && !json.loading && (!json.blob || !!cachedUrl),
  )
  if (json.loading || (json.blob && !cachedUrl))
    return <div className="studio-loading">正在读取 JSON…</div>

  if (kind === 'image') {
    if (!blobUrl) {
      return <div className="ide-preview-empty ide-muted">正在加载图片…</div>
    }
    return <ZoomableImagePreview src={blobUrl} alt={entry.path} compact={compact} />
  }

  if (kind === 'audio')
    return blobUrl ? (
      <AudioPreview key={blobUrl} url={blobUrl} />
    ) : (
      <div className="studio-loading">读取音频…</div>
    )
  if (/\.(ttf|otf|woff2?)$/i.test(entry.path))
    return blobUrl ? (
      <FontPreview key={blobUrl} url={blobUrl} />
    ) : (
      <div className="studio-loading">读取字体…</div>
    )

  if (kind === 'model') {
    return (
      <div className={compact ? 'ide-pane-model' : 'ide-model-block'}>
        <BbmodelPreview url={cachedUrl ?? href} />
      </div>
    )
  }

  if (isHtml) {
    return <HtmlWebPreview href={href} path={entry.path} compact={compact} />
  }

  if (isText) {
    return <TextLines text={textState.text} truncated={textState.truncated} />
  }

  return (
    <div className="ide-diff-empty">
      <FileIcon size={compact ? 18 : 26} />
      <div>该类型暂不支持预览，可下载后查看</div>
    </div>
  )
}

/** 资源管理器网格用的缩略图：图片加载真实缩略图，其余用类型图标 */
export function FileThumb({ org, repo, entry }: { org: string; repo: string; entry: TreeEntry }) {
  const kind = previewKind(entry.path, entry.modelFormat)
  const href = objectUrl(org, repo, entry.sha256)
  const blobUrl = useBlobUrl(href, kind === 'image' ? mimeForPath(entry.path) : null)

  if (kind === 'image') {
    return (
      <div className="ide-file-thumb ide-file-thumb-image">
        {blobUrl ? (
          <img src={blobUrl} alt={entry.path} className="ide-file-thumb-img" loading="lazy" />
        ) : null}
      </div>
    )
  }
  if (kind === 'audio') {
    return (
      <div className="ide-file-thumb">
        <Music size={34} />
      </div>
    )
  }
  if (kind === 'model') {
    return (
      <div className="ide-file-thumb">
        <Box size={34} />
      </div>
    )
  }
  if (isTextPath(entry.path)) {
    return (
      <div className="ide-file-thumb">
        <FileText size={34} />
      </div>
    )
  }
  return (
    <div className="ide-file-thumb">
      <FileIcon size={34} />
    </div>
  )
}
