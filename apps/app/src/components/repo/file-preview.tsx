import { useEffect, useState } from 'react'
import { Box, File as FileIcon, FileText, Music } from 'lucide-react'
import { objectUrl, type TreeEntry } from '@allin-assets/api-client'
import { isTextPath, mimeForPath, previewKind } from '@/lib/format'
import { BbmodelPreview } from '@/components/bbmodel-preview'

/** 拉取对象 Blob 并生成本地 URL（下载接口统一 octet-stream，按扩展名拼 MIME） */
function useBlobUrl(url: string, mime: string | null): string | null {
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!mime) return
    let cancelled = false
    let created: string | null = null
    setBlobUrl(null)
    void (async () => {
      try {
        const res = await fetch(url, { credentials: 'include' })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const blob = new Blob([await res.arrayBuffer()], { type: mime })
        created = URL.createObjectURL(blob)
        if (!cancelled) setBlobUrl(created)
      } catch {
        // 加载失败则保持占位
      }
    })()
    return () => {
      cancelled = true
      if (created) URL.revokeObjectURL(created)
    }
  }, [url, mime])
  return blobUrl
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

/**
 * 资产文件预览（图片 / 音频 / bbmodel / 文本）。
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
  const kind = previewKind(entry.path)
  const href = objectUrl(org, repo, entry.sha256)
  const blobUrl = useBlobUrl(
    href,
    kind === 'image' || kind === 'audio' ? mimeForPath(entry.path) : null,
  )
  const isText = kind === 'other' && isTextPath(entry.path)
  const textState = useObjectText(href, isText)

  if (kind === 'image') {
    if (!blobUrl) {
      return <div className="ide-preview-empty ide-muted">正在加载图片…</div>
    }
    return (
      <div className={compact ? 'ide-pane-preview' : 'ide-preview-frame'}>
        <div className="ide-checker ide-preview-inner">
          <img src={blobUrl} alt={entry.path} className="ide-preview-img" />
        </div>
      </div>
    )
  }

  if (kind === 'audio') {
    return (
      <div className={compact ? 'ide-pane-audio' : 'ide-audio-block'}>
        <div className="ide-audio-icon">
          <Music size={compact ? 18 : 26} />
        </div>
        {blobUrl ? (
          <audio controls src={blobUrl} className="ide-audio-player" preload="metadata" />
        ) : (
          <span className="ide-muted" style={{ fontSize: 11 }}>
            正在加载音频…
          </span>
        )}
      </div>
    )
  }

  if (kind === 'model') {
    return (
      <div className={compact ? 'ide-pane-model' : 'ide-model-block'}>
        <BbmodelPreview url={href} />
      </div>
    )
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
  const kind = previewKind(entry.path)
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
