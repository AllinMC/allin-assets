import { Folder } from 'lucide-react'
import type { ChangeAction, TreeEntry } from '@allin-assets/api-client'
import { Badge, cn } from '@allin-assets/ui'
import { ACTION_META, formatBytes } from '@/lib/format'
import { FileThumb } from '@/components/repo/file-preview'

export interface RepoFolderEntry {
  path: string
  name: string
}

/** 资源管理器方格视图：文件夹 + 资产缩略图 */
export function RepoFileGrid({
  org,
  repo,
  folders,
  files,
  selectedPath,
  statusByPath,
  onOpenFolder,
  onSelectFile,
}: {
  org: string
  repo: string
  folders: RepoFolderEntry[]
  files: TreeEntry[]
  selectedPath: string | null
  statusByPath: Map<string, ChangeAction>
  onOpenFolder: (path: string) => void
  onSelectFile: (path: string) => void
}) {
  if (folders.length === 0 && files.length === 0) {
    return <div className="ide-diff-empty">这个文件夹是空的</div>
  }
  return (
    <div className="ide-file-grid">
      {folders.map((folder) => (
        <button
          key={`dir:${folder.path}`}
          type="button"
          className="ide-file-card folder"
          onClick={() => onOpenFolder(folder.path)}
        >
          <div className="ide-file-thumb">
            <Folder size={34} />
          </div>
          <div className="ide-file-name">{folder.name}</div>
          <div className="ide-file-footer">
            <span>文件夹</span>
          </div>
        </button>
      ))}
      {files.map((entry) => {
        const status = statusByPath.get(entry.path)
        return (
          <button
            key={entry.path}
            type="button"
            className={cn('ide-file-card', selectedPath === entry.path && 'on')}
            onClick={() => onSelectFile(entry.path)}
          >
            <FileThumb org={org} repo={repo} entry={entry} />
            <div className="ide-file-name">{entry.path.split('/').pop()}</div>
            <div className="ide-file-footer">
              <span className="ide-mono">{formatBytes(entry.size)}</span>
              <span className="ide-grow" />
              {status && (
                <Badge variant="outline" className={ACTION_META[status].className}>
                  {ACTION_META[status].letter}
                </Badge>
              )}
            </div>
          </button>
        )
      })}
    </div>
  )
}
