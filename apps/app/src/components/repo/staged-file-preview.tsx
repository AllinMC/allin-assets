import { useEffect, useState } from 'react'
import { File as FileIcon, Music } from 'lucide-react'
import { isHtmlPath, isTextPath, previewKind } from '@/lib/format'
import type { StagedAsset } from '@/lib/staging'
import { HtmlSandboxFrame } from '@/components/repo/html-sandbox-frame'
import { BbmodelPreview } from '@/components/bbmodel-preview'
import { ZoomableImagePreview } from '@/components/repo/zoomable-image-preview'

/** 暂存图片的可缩放预览（用于右侧详情紧凑预览框） */
export function StagedImagePreview({
  row,
  compact = false,
}: {
  row: Pick<StagedAsset, 'path' | 'file'>
  compact?: boolean
}) {
  const [url, setUrl] = useState<string | null>(null)
  const isImage = previewKind(row.path) === 'image'

  useEffect(() => {
    if (!isImage) {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(row.file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [isImage, row.file])

  if (!isImage) return null
  return url ? (
    <ZoomableImagePreview src={url} alt={row.path} compact={compact} />
  ) : (
    <div className="ide-preview-empty ide-muted">正在加载图片…</div>
  )
}

/** 暂存素材窗口预览：优先读取本地 File 对象，支持图片 / 音频 / bbmodel / 文本 */
export function StagedFilePreview({
  row,
  compact = false,
}: {
  row: StagedAsset
  compact?: boolean
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const kind = previewKind(row.path)
  const isHtml = kind === 'other' && isHtmlPath(row.path)
  const isText = kind === 'other' && isTextPath(row.path) && !isHtml

  useEffect(() => {
    const blob = isHtml ? row.file.slice(0, row.file.size, 'text/html') : row.file
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [isHtml, row.file])

  useEffect(() => {
    if (!isText) {
      setText(null)
      setTruncated(false)
      return
    }
    let cancelled = false
    void row.file
      .text()
      .then((content) => {
        if (cancelled) return
        let next = content
        let cut = false
        if (next.length > 128 * 1024) {
          next = next.slice(0, 128 * 1024)
          cut = true
        }
        const lines = next.split('\n')
        if (lines.length > 500) {
          next = lines.slice(0, 500).join('\n')
          cut = true
        }
        setText(next)
        setTruncated(cut)
      })
      .catch(() => {
        if (!cancelled) setText('')
      })
    return () => {
      cancelled = true
    }
  }, [isText, row.file])

  if (kind === 'image') {
    return url ? (
      <ZoomableImagePreview src={url} alt={row.path} compact={compact} />
    ) : (
      <div className="ide-preview-empty ide-muted">正在加载图片…</div>
    )
  }

  if (kind === 'audio') {
    return (
      <div className={compact ? 'ide-pane-audio' : 'ide-audio-block'}>
        <div className="ide-audio-icon">
          <Music size={compact ? 18 : 26} />
        </div>
        {url ? (
          <audio controls src={url} className="ide-audio-player" preload="metadata" />
        ) : (
          <span className="ide-muted" style={{ fontSize: 11 }}>
            正在加载音频…
          </span>
        )}
      </div>
    )
  }

  if (kind === 'model') {
    return url ? (
      <div className={compact ? 'ide-pane-model' : 'ide-model-block'}>
        <BbmodelPreview url={url} />
      </div>
    ) : (
      <div className="ide-preview-empty ide-muted">正在加载模型…</div>
    )
  }

  if (isHtml) {
    return (
      <div className={compact ? 'ide-pane-html' : 'ide-html-standalone'}>
        {url ? (
          <div className="ide-html-frame-wrap">
            <HtmlSandboxFrame src={url} title={`${row.path} 网页预览`} />
          </div>
        ) : (
          <div className="ide-preview-empty ide-muted">正在加载网页…</div>
        )}
      </div>
    )
  }

  if (isText) {
    if (text === null) {
      return <div className="ide-preview-empty ide-muted">正在读取文本…</div>
    }
    return (
      <pre className={compact ? 'ws-pv-text-preview ws-detail-text-preview' : 'ws-pv-text-preview'}>
        {text}
        {truncated ? '\n…（内容较长，仅展示前 500 行）' : ''}
      </pre>
    )
  }

  return (
    <div className="ide-diff-empty">
      <FileIcon size={26} />
      <div>该类型暂不支持预览，可下载后查看</div>
    </div>
  )
}
