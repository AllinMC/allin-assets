import { ArrowDown, ArrowUp, Folder, Lock } from 'lucide-react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { ChangeAction, TreeEntry } from '@allin-assets/api-client'
import { Badge, cn } from '@allin-assets/ui'
import { ACTION_META, fileTypeLabel, formatBytes, formatTime } from '@/lib/format'
import { FileThumb } from '@/components/repo/file-preview'
import { FileTypeIcon } from '@/components/repo/file-type-icon'

export interface RepoFolderEntry {
  path: string
  name: string
  createdAt?: string
  modifiedAt?: string
  size?: number
}

export type RepoSortKey = 'name' | 'date' | 'created' | 'type' | 'size'
export type RepoSortDir = 'asc' | 'desc'

function formatDateValue(value?: string | null): string {
  return value ? formatTime(value) : '—'
}

function displayName(path: string, relativeTo?: string): string {
  if (relativeTo !== undefined) {
    if (relativeTo === '') return path
    if (path.startsWith(`${relativeTo}/`)) return path.slice(relativeTo.length + 1)
  }
  return path.split('/').pop() ?? path
}

/** 资源管理器方格视图（Windows 大图标）：文件夹 + 资产缩略图 */
export function RepoFileGrid({
  org,
  repo,
  folders,
  files,
  selectedPath,
  selectedPaths,
  statusByPath,
  lockedPaths,
  relativeTo,
  onOpenFolder,
  onSelectFile,
  onOpenFile,
  onContextMenu,
  onFolderContextMenu,
}: {
  org: string
  repo: string
  folders: RepoFolderEntry[]
  files: TreeEntry[]
  selectedPath: string | null
  selectedPaths?: string[]
  statusByPath: Map<string, ChangeAction>
  lockedPaths?: Set<string>
  relativeTo?: string
  onOpenFolder: (path: string) => void
  onSelectFile: (path: string, event: ReactMouseEvent<Element>) => void
  onOpenFile?: (path: string) => void
  onContextMenu?: (path: string, event: ReactMouseEvent<Element>) => void
  onFolderContextMenu?: (path: string, event: ReactMouseEvent<Element>) => void
}) {
  const selectedSet = new Set(selectedPaths ?? (selectedPath ? [selectedPath] : []))
  if (folders.length === 0 && files.length === 0) {
    return <div className="ide-diff-empty">这个文件夹是空的</div>
  }
  return (
    <div className="ide-file-grid" role="listbox" aria-label="素材列表" aria-multiselectable="true">
      {folders.map((folder) => (
        <button
          key={`dir:${folder.path}`}
          type="button"
          className="ide-file-card folder"
          onClick={() => onOpenFolder(folder.path)}
          onContextMenu={(event) => onFolderContextMenu?.(folder.path, event)}
        >
          <div className="ide-file-thumb">
            <Folder size={34} />
          </div>
          <div className="ide-file-name" title={folder.path}>
            {displayName(folder.path, relativeTo)}
          </div>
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
            role="option"
            aria-selected={selectedSet.has(entry.path)}
            className={cn('ide-file-card', selectedSet.has(entry.path) && 'on')}
            onClick={(event) => onSelectFile(entry.path, event)}
            onDoubleClick={() => onOpenFile?.(entry.path)}
            onContextMenu={(event) => onContextMenu?.(entry.path, event)}
          >
            <FileThumb org={org} repo={repo} entry={entry} />
            <div className="ide-file-name" title={entry.path}>
              {displayName(entry.path, relativeTo)}
            </div>
            <div className="ide-file-footer">
              <span className="ide-mono">{formatBytes(entry.size)}</span>
              <span className="ide-grow" />
              {lockedPaths?.has(entry.path) && (
                <Lock size={11} className="ws-lock-ic" aria-label="已锁定" />
              )}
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

/** Windows 资源管理器「详细信息」列表视图（可按列排序） */
export function RepoFileTable({
  folders,
  files,
  selectedPath,
  selectedPaths,
  statusByPath,
  lockedPaths,
  sortKey,
  sortDir,
  onSort,
  relativeTo,
  revisionTime,
  onOpenFolder,
  onSelectFile,
  onOpenFile,
  onContextMenu,
  onFolderContextMenu,
}: {
  folders: RepoFolderEntry[]
  files: TreeEntry[]
  selectedPath: string | null
  selectedPaths?: string[]
  statusByPath: Map<string, ChangeAction>
  lockedPaths?: Set<string>
  sortKey: RepoSortKey
  sortDir: RepoSortDir
  onSort: (key: RepoSortKey) => void
  relativeTo?: string
  revisionTime?: string | null
  onOpenFolder: (path: string) => void
  onSelectFile: (path: string, event: ReactMouseEvent<Element>) => void
  onOpenFile?: (path: string) => void
  onContextMenu?: (path: string, event: ReactMouseEvent<Element>) => void
  onFolderContextMenu?: (path: string, event: ReactMouseEvent<Element>) => void
}) {
  const selectedSet = new Set(selectedPaths ?? (selectedPath ? [selectedPath] : []))
  const sortIcon = (key: RepoSortKey) =>
    sortKey === key ? (
      sortDir === 'asc' ? (
        <ArrowUp size={11} className="win-sort-ic" />
      ) : (
        <ArrowDown size={11} className="win-sort-ic" />
      )
    ) : null
  const header = (key: RepoSortKey, label: string, className?: string) => (
    <button
      type="button"
      className={cn('win-th', className)}
      onClick={() => onSort(key)}
      aria-label={`按${label}排序`}
    >
      <span>{label}</span>
      {sortIcon(key)}
    </button>
  )

  return (
    <div className="win-table">
      <div className="win-thead">
        {header('name', '名称', 'win-col-name')}
        {header('date', '修改日期', 'win-col-date')}
        {header('created', '创建日期', 'win-col-created')}
        {header('type', '类型', 'win-col-type')}
        {header('size', '大小', 'win-col-size')}
      </div>
      <div className="win-tbody">
        {folders.map((folder) => (
          <button
            key={`dir:${folder.path}`}
            type="button"
            className="win-row folder"
            onClick={() => onOpenFolder(folder.path)}
            onContextMenu={(event) => onFolderContextMenu?.(folder.path, event)}
          >
            <span className="win-cell win-col-name">
              <FileTypeIcon folder size={16} />
              <span className="win-name-text">{displayName(folder.path, relativeTo)}</span>
            </span>
            <span className="win-cell win-col-date">
              {formatDateValue(folder.modifiedAt ?? revisionTime)}
            </span>
            <span className="win-cell win-col-created">{formatDateValue(folder.createdAt)}</span>
            <span className="win-cell win-col-type">文件夹</span>
            <span className="win-cell win-col-size" />
          </button>
        ))}
        {files.map((entry) => {
          const status = statusByPath.get(entry.path)
          return (
            <button
              key={entry.path}
              type="button"
              role="option"
              aria-selected={selectedSet.has(entry.path)}
              className={cn('win-row', selectedSet.has(entry.path) && 'sel')}
              onClick={(event) => onSelectFile(entry.path, event)}
              onDoubleClick={() => onOpenFile?.(entry.path)}
              onContextMenu={(event) => onContextMenu?.(entry.path, event)}
              title={entry.path}
            >
              <span className="win-cell win-col-name">
                <FileTypeIcon modelFormat={entry.modelFormat} path={entry.path} size={16} />
                <span className="win-name-text">{displayName(entry.path, relativeTo)}</span>
                {lockedPaths?.has(entry.path) && (
                  <Lock size={11} className="ws-lock-ic" aria-label="已锁定" />
                )}
                {status && (
                  <Badge variant="outline" className={ACTION_META[status].className}>
                    {ACTION_META[status].letter}
                  </Badge>
                )}
              </span>
              <span className="win-cell win-col-date">
                {formatDateValue(entry.modifiedAt ?? revisionTime)}
              </span>
              <span className="win-cell win-col-created">{formatDateValue(entry.createdAt)}</span>
              <span className="win-cell win-col-type">
                {fileTypeLabel(entry.path, entry.modelFormat)}
              </span>
              <span className="win-cell win-col-size">{formatBytes(entry.size)}</span>
            </button>
          )
        })}
        {folders.length === 0 && files.length === 0 && (
          <div className="ide-diff-empty">这个文件夹是空的</div>
        )}
      </div>
    </div>
  )
}

/** 资源管理器图标视图（紧凑图标网格） */
export function RepoFileIcons({
  org,
  repo,
  folders,
  files,
  selectedPath,
  selectedPaths,
  statusByPath,
  lockedPaths,
  relativeTo,
  onOpenFolder,
  onSelectFile,
  onOpenFile,
  onContextMenu,
  onFolderContextMenu,
}: {
  org: string
  repo: string
  folders: RepoFolderEntry[]
  files: TreeEntry[]
  selectedPath: string | null
  selectedPaths?: string[]
  statusByPath: Map<string, ChangeAction>
  lockedPaths?: Set<string>
  relativeTo?: string
  onOpenFolder: (path: string) => void
  onSelectFile: (path: string, event: ReactMouseEvent<Element>) => void
  onOpenFile?: (path: string) => void
  onContextMenu?: (path: string, event: ReactMouseEvent<Element>) => void
  onFolderContextMenu?: (path: string, event: ReactMouseEvent<Element>) => void
}) {
  const selectedSet = new Set(selectedPaths ?? (selectedPath ? [selectedPath] : []))
  if (folders.length === 0 && files.length === 0) {
    return <div className="ide-diff-empty">这个路径 / 分类下暂无素材</div>
  }
  return (
    <div className="ws-icon-grid" role="listbox" aria-label="素材图标" aria-multiselectable="true">
      {folders.map((folder) => (
        <button
          key={`dir:${folder.path}`}
          type="button"
          className="ws-icon-card folder"
          onClick={() => onOpenFolder(folder.path)}
          onContextMenu={(event) => onFolderContextMenu?.(folder.path, event)}
          title={folder.path}
        >
          <div className="ws-icon-thumb ws-icon-folder">
            <Folder size={30} />
          </div>
          <div className="ws-icon-name" title={folder.path}>
            {displayName(folder.path, relativeTo)}
          </div>
          <div className="ws-icon-meta">文件夹</div>
        </button>
      ))}
      {files.map((entry) => {
        const status = statusByPath.get(entry.path)
        const active = selectedSet.has(entry.path)
        const name = displayName(entry.path, relativeTo)
        return (
          <button
            key={entry.path}
            type="button"
            role="option"
            aria-selected={active}
            className={cn('ws-icon-card', active && 'on')}
            onClick={(event) => onSelectFile(entry.path, event)}
            onDoubleClick={() => onOpenFile?.(entry.path)}
            onContextMenu={(event) => onContextMenu?.(entry.path, event)}
            title={entry.path}
          >
            <div className="ws-icon-thumb">
              <FileThumb org={org} repo={repo} entry={entry} />
              {status && (
                <Badge
                  variant="outline"
                  className={cn(ACTION_META[status].className, 'ws-icon-badge')}
                >
                  {ACTION_META[status].letter}
                </Badge>
              )}
              {lockedPaths?.has(entry.path) && (
                <Lock size={11} className="ws-lock-ic ws-icon-lock" aria-label="已锁定" />
              )}
            </div>
            <div className="ws-icon-name" title={name}>
              {name}
            </div>
            <div className="ws-icon-meta">{formatBytes(entry.size)}</div>
          </button>
        )
      })}
    </div>
  )
}
