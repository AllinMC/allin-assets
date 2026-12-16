import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, HardDrive, History, Home } from 'lucide-react'
import type { ChangeAction, DiffEntry, TreeEntry } from '@allin-assets/api-client'
import { Badge, cn } from '@allin-assets/ui'
import { ACTION_META } from '@/lib/format'
import { FileTypeIcon } from '@/components/repo/file-type-icon'

interface FolderNode {
  name: string
  path: string
  folders: FolderNode[]
}

function buildFolderTree(entries: TreeEntry[]): FolderNode {
  const root: FolderNode = { name: '', path: '', folders: [] }
  const map = new Map<string, FolderNode>([['', root]])
  for (const entry of entries) {
    const parts = entry.path.split('/')
    let current = root
    let prefix = ''
    for (let index = 0; index < parts.length - 1; index++) {
      const name = parts[index]!
      prefix = prefix ? `${prefix}/${name}` : name
      let next = map.get(prefix)
      if (!next) {
        next = { name, path: prefix, folders: [] }
        map.set(prefix, next)
        current.folders.push(next)
      }
      current = next
    }
  }
  const sortNode = (node: FolderNode) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name))
    node.folders.forEach(sortNode)
  }
  sortNode(root)
  return root
}

/** Windows 资源管理器风格的导航窗格：快速访问 / 此电脑（文件夹树）/ 最近更改 */
export function RepoFileTree({
  entries,
  revision,
  selectedPath,
  selectedDir,
  statusByPath,
  changedEntries,
  rootName,
  onSelectFile,
  onSelectDir,
}: {
  entries: TreeEntry[]
  revision: number
  selectedPath: string | null
  selectedDir: string
  statusByPath: Map<string, ChangeAction>
  changedEntries: DiffEntry[]
  rootName: string
  onSelectFile: (path: string) => void
  onSelectDir: (path: string) => void
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const tree = useMemo(() => buildFolderTree(entries), [entries])
  const recentChanges = useMemo(
    () => changedEntries.filter((entry) => entry.action !== 'delete').slice(0, 6),
    [changedEntries],
  )
  const changedPaths = useMemo(() => [...statusByPath.keys()], [statusByPath])
  const folderHasChanges = (path: string) =>
    changedPaths.some((changed) => changed.startsWith(`${path}/`))

  const toggle = (path: string) => setCollapsed((state) => ({ ...state, [path]: !state[path] }))

  const renderFolder = (node: FolderNode, depth: number) => {
    const isCollapsed = !!collapsed[node.path]
    const hasChildren = node.folders.length > 0
    return (
      <div key={`dir:${node.path}`}>
        <button
          type="button"
          className={cn('win-nav-item win-tree-row', selectedDir === node.path && 'sel')}
          style={{ paddingLeft: 8 + depth * 14 }}
          onClick={() => {
            onSelectDir(node.path)
            if (isCollapsed) setCollapsed((state) => ({ ...state, [node.path]: false }))
          }}
        >
          <span
            className="win-tree-chev"
            onClick={(event) => {
              event.stopPropagation()
              if (hasChildren) toggle(node.path)
            }}
          >
            {hasChildren ? (
              isCollapsed ? (
                <ChevronRight size={10} />
              ) : (
                <ChevronDown size={10} />
              )
            ) : null}
          </span>
          <FileTypeIcon folder size={14} />
          <span className="win-nav-label">{node.name}</span>
          {folderHasChanges(node.path) && <span className="win-nav-dot" title="包含更改" />}
        </button>
        {!isCollapsed && node.folders.map((child) => renderFolder(child, depth + 1))}
      </div>
    )
  }

  return (
    <nav className="win-nav" aria-label="资源管理器导航窗格">
      <div className="win-nav-group">
        <div className="win-nav-heading">快速访问</div>
        <button type="button" className="win-nav-item" onClick={() => onSelectDir('')}>
          <Home size={14} className="win-ic" />
          <span className="win-nav-label">主文件夹</span>
        </button>
        {tree.folders.slice(0, 6).map((folder) => (
          <button
            key={`quick:${folder.path}`}
            type="button"
            className="win-nav-item"
            onClick={() => onSelectDir(folder.path)}
          >
            <FileTypeIcon folder size={14} />
            <span className="win-nav-label">{folder.name}</span>
          </button>
        ))}
      </div>

      <div className="win-nav-group">
        <div className="win-nav-heading">此电脑</div>
        <div className="win-tree">
          <button
            type="button"
            className={cn('win-nav-item win-tree-row', selectedDir === '' && 'sel')}
            onClick={() => onSelectDir('')}
          >
            <span
              className="win-tree-chev"
              onClick={(event) => {
                event.stopPropagation()
                if (tree.folders.length > 0) toggle('')
              }}
            >
              {tree.folders.length > 0 ? (
                collapsed[''] ? (
                  <ChevronRight size={10} />
                ) : (
                  <ChevronDown size={10} />
                )
              ) : null}
            </span>
            <HardDrive size={14} className="win-ic drive" />
            <span className="win-nav-label">{rootName}</span>
            {changedPaths.length > 0 && <span className="win-nav-dot" title="包含更改" />}
            <span className="win-nav-meta">r{revision}</span>
          </button>
          {!collapsed[''] && tree.folders.map((folder) => renderFolder(folder, 1))}
          {entries.length === 0 && <div className="win-nav-empty">这个修订里还没有文件</div>}
        </div>
      </div>

      {recentChanges.length > 0 && (
        <div className="win-nav-group">
          <div className="win-nav-heading">
            <History size={11} /> 最近更改
          </div>
          {recentChanges.map((entry) => {
            const status = entry.action
            return (
              <button
                key={`changed:${entry.path}`}
                type="button"
                className={cn('win-nav-item', selectedPath === entry.path && 'sel')}
                onClick={() => onSelectFile(entry.path)}
                title={entry.path}
              >
                <FileTypeIcon path={entry.path} size={14} />
                <span className="win-nav-label">{entry.path.split('/').pop()}</span>
                <Badge variant="outline" className={ACTION_META[status].className}>
                  {ACTION_META[status].letter}
                </Badge>
              </button>
            )
          })}
        </div>
      )}
    </nav>
  )
}
