import type { ChangeAction, TreeEntry } from '@allin-assets/api-client'
import { Badge } from '@allin-assets/ui'
import { formatBytes } from '@/lib/format'
import { FilePreview } from '@/components/repo/file-preview'

/** 文件浏览视图（中央编辑区）：选中文件的预览 */
export function RepoFilesView({
  org,
  repo,
  entry,
  rev,
  status,
}: {
  org: string
  repo: string
  entry: TreeEntry | null
  rev: number
  status: ChangeAction | undefined
}) {
  if (!entry) {
    return <div className="ide-diff-empty">选择左侧文件查看预览</div>
  }
  const isVisual = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ogg|mp3|wav|m4a|flac|aac|bbmodel)$/i.test(
    entry.path,
  )
  return (
    <div className={isVisual ? 'ide-canvas' : 'ide-file-plain'}>
      {isVisual && (
        <div className="ide-canvas-tools">
          <Badge variant="outline" className="ide-chip-btn">
            1:1
          </Badge>
          <Badge variant="outline" className="ide-chip-btn">
            适应窗口
          </Badge>
          <span className="ide-mono">{formatBytes(entry.size)}</span>
        </div>
      )}
      <FilePreview org={org} repo={repo} entry={entry} />
      {isVisual && (
        <div className="ide-canvas-caption ide-mono">
          {entry.path} · r{rev}
          {status
            ? ` · ${status === 'add' ? '新增' : status === 'modify' ? '修改' : '未修改'}`
            : ''}
        </div>
      )}
    </div>
  )
}
