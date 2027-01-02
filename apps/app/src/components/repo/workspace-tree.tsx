import { useMemo, useState, type DragEvent } from 'react'
import { ChevronDown, ChevronRight, Folder, Lock, Package, Star } from 'lucide-react'
import type { ChangeAction } from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'

interface FolderNode {
  name: string
  path: string
  folders: FolderNode[]
  fileCount: number
}

const EMPTY_FAVORITES = new Set<string>()

function buildFolderTree(entries: Array<{ path: string }>): FolderNode {
  const root: FolderNode = { name: '', path: '', folders: [], fileCount: 0 }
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
        next = { name, path: prefix, folders: [], fileCount: 0 }
        map.set(prefix, next)
        current.folders.push(next)
      }
      current.fileCount += 1
      current = next
    }
    current.fileCount += 1
  }
  const sortNode = (node: FolderNode) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name))
    node.folders.forEach(sortNode)
  }
  sortNode(root)
  return root
}

/** 仓库路径树（仅目录）：支持展开 / 折叠、收藏固定，显示素材数与更改 / 锁定标记 */
export function WorkspaceTree({
  entries,
  selectedDir,
  statusByPath,
  lockedPaths,
  favoritePaths,
  onSelectDir,
  onToggleFavorite,
  onFavoriteDragStart,
  emptyText = '这个修订里还没有文件',
  rootLabel = '全部素材',
}: {
  entries: Array<{ path: string }>
  selectedDir: string | null
  statusByPath: Map<string, ChangeAction>
  lockedPaths?: Set<string>
  favoritePaths?: Set<string>
  onSelectDir: (path: string) => void
  onToggleFavorite?: (path: string, label: string) => void
  onFavoriteDragStart?: (event: DragEvent<HTMLButtonElement>, path: string, label: string) => void
  emptyText?: string
  rootLabel?: string
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const tree = useMemo(() => buildFolderTree(entries), [entries])
  const changedPaths = useMemo(() => [...statusByPath.keys()], [statusByPath])
  const locked = useMemo(() => [...(lockedPaths ?? [])], [lockedPaths])
  const favorites = favoritePaths ?? EMPTY_FAVORITES

  const hasChange = (path: string) => changedPaths.some((changed) => changed.startsWith(`${path}/`))
  const hasLock = (path: string) => locked.some((item) => item.startsWith(`${path}/`))
  const toggle = (path: string) => setCollapsed((state) => ({ ...state, [path]: !state[path] }))

  const renderStar = (path: string, label: string) => {
    if (!onToggleFavorite) return null
    const active = favorites.has(path)
    return (
      <button
        type="button"
        className={cn('ws-tree-star', active && 'on')}
        aria-label={active ? `取消收藏 ${label}` : `收藏 ${label}`}
        aria-pressed={active}
        title={active ? '取消收藏' : '收藏到快速访问'}
        onClick={(event) => {
          event.stopPropagation()
          onToggleFavorite(path, label)
        }}
      >
        <Star size={12} fill={active ? 'currentColor' : 'none'} />
      </button>
    )
  }

  const renderFolder = (node: FolderNode, depth: number) => {
    const isCollapsed = !!collapsed[node.path]
    const children = node.folders
    const isPackage = children.length === 0
    return (
      <div key={`dir:${node.path}`}>
        <div className="ws-tree-line">
          <button
            type="button"
            className={cn('win-nav-item ws-tree-row', selectedDir === node.path && 'sel')}
            style={{ paddingLeft: 8 + depth * 13 }}
            onClick={() => onSelectDir(node.path)}
            title={node.path}
            draggable={!!onFavoriteDragStart}
            onDragStart={(event) => onFavoriteDragStart?.(event, node.path, node.name)}
          >
            <span
              className="win-tree-chev"
              onClick={(event) => {
                event.stopPropagation()
                if (children.length > 0) toggle(node.path)
              }}
            >
              {children.length > 0 ? (
                isCollapsed ? (
                  <ChevronRight size={10} />
                ) : (
                  <ChevronDown size={10} />
                )
              ) : null}
            </span>
            {isPackage ? (
              <Package size={14} className="win-ic model ws-fold-ic" />
            ) : (
              <Folder size={14} className="win-ic folder" />
            )}
            <span className="win-nav-label">{node.name}</span>
            {hasChange(node.path) && <span className="win-nav-dot" title="包含更改" />}
            {hasLock(node.path) && (
              <Lock size={11} className="ws-lock-ic" aria-label="包含锁定文件" />
            )}
            <span className="win-nav-meta">{node.fileCount}</span>
          </button>
          {renderStar(node.path, node.name)}
        </div>
        {!isCollapsed && children.map((child) => renderFolder(child, depth + 1))}
      </div>
    )
  }

  return (
    <nav className="win-nav ws-tree" aria-label="仓库结构">
      <div className="ws-tree-line">
        <button
          type="button"
          className={cn('win-nav-item ws-tree-row', selectedDir === '' && 'sel')}
          onClick={() => onSelectDir('')}
          draggable={!!onFavoriteDragStart}
          onDragStart={(event) => onFavoriteDragStart?.(event, '', rootLabel)}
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
          <Folder size={14} className="win-ic folder" />
          <span className="win-nav-label" style={{ fontWeight: 600 }}>
            {rootLabel}
          </span>
          {hasChange('') && <span className="win-nav-dot" title="包含更改" />}
          <span className="win-nav-meta">{tree.fileCount}</span>
        </button>
        {renderStar('', rootLabel)}
      </div>
      {!collapsed[''] && tree.folders.map((folder) => renderFolder(folder, 1))}
      {entries.length === 0 && <div className="win-nav-empty">{emptyText}</div>}
    </nav>
  )
}
