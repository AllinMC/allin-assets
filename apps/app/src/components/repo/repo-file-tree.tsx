import { useMemo, useState } from 'react'
import {
  Box,
  ChevronDown,
  ChevronRight,
  File as FileIcon,
  FileImage,
  FileText,
  Folder,
  Music,
  Search,
} from 'lucide-react'
import type { ChangeAction, TreeEntry } from '@allin-assets/api-client'
import { ACTION_META, isTextPath, previewKind } from '@/lib/format'
import { cn } from '@allin-assets/ui'

interface FolderNode {
  name: string
  path: string
  folders: FolderNode[]
  files: TreeEntry[]
}

function buildTree(entries: TreeEntry[]): FolderNode {
  const root: FolderNode = { name: '', path: '', folders: [], files: [] }
  const folderMap = new Map<string, FolderNode>([['', root]])
  for (const entry of entries) {
    const parts = entry.path.split('/')
    let current = root
    let prefix = ''
    for (let index = 0; index < parts.length - 1; index++) {
      const name = parts[index]!
      prefix = prefix ? `${prefix}/${name}` : name
      let next = folderMap.get(prefix)
      if (!next) {
        next = { name, path: prefix, folders: [], files: [] }
        folderMap.set(prefix, next)
        current.folders.push(next)
      }
      current = next
    }
    current.files.push(entry)
  }
  const sortNode = (node: FolderNode) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name))
    node.files.sort((a, b) => a.path.localeCompare(b.path))
    node.folders.forEach(sortNode)
  }
  sortNode(root)
  return root
}

function EntryIcon({ path }: { path: string }) {
  const kind = previewKind(path)
  if (kind === 'image') return <FileImage size={13} />
  if (kind === 'audio') return <Music size={13} />
  if (kind === 'model') return <Box size={13} />
  if (isTextPath(path)) return <FileText size={13} />
  return <FileIcon size={13} />
}

/** 项目工具窗口：某修订的文件树（带 A/M/D 变更标记与过滤） */
export function RepoFileTree({
  entries,
  selectedPath,
  statusByPath,
  onSelect,
}: {
  entries: TreeEntry[]
  selectedPath: string | null
  statusByPath: Map<string, ChangeAction>
  onSelect: (path: string) => void
}) {
  const [filter, setFilter] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const tree = useMemo(() => {
    const keyword = filter.trim().toLowerCase()
    const visible = keyword
      ? entries.filter((entry) => entry.path.toLowerCase().includes(keyword))
      : entries
    return buildTree(visible)
  }, [entries, filter])

  const toggle = (path: string) => setCollapsed((state) => ({ ...state, [path]: !state[path] }))

  const renderFolder = (node: FolderNode, depth: number) => {
    const isCol = !!collapsed[node.path]
    return (
      <div key={`dir:${node.path}`}>
        <button
          className="ide-tree-row"
          style={{ paddingLeft: 8 + depth * 12 }}
          onClick={() => toggle(node.path)}
        >
          <span className="chev">
            {isCol ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
          </span>
          <span className="icn">
            <Folder size={13} />
          </span>
          <span className="fname">{node.name}</span>
          <span className="ide-muted ide-mono" style={{ fontSize: 9.5 }}>
            {node.folders.length + node.files.length}
          </span>
        </button>
        {!isCol && (
          <>
            {node.folders.map((child) => renderFolder(child, depth + 1))}
            {node.files.map((entry) => renderFile(entry, depth + 1))}
          </>
        )}
      </div>
    )
  }

  const renderFile = (entry: TreeEntry, depth: number) => {
    const status = statusByPath.get(entry.path)
    return (
      <button
        key={entry.path}
        className={cn('ide-tree-row', selectedPath === entry.path && 'sel')}
        style={{ paddingLeft: 8 + depth * 12 }}
        onClick={() => onSelect(entry.path)}
      >
        <span className="chev" />
        <span className="icn">
          <EntryIcon path={entry.path} />
        </span>
        <span className="fname">{entry.path.split('/').pop()}</span>
        {status && (
          <span className={`ide-st-${ACTION_META[status].letter}`}>
            {ACTION_META[status].letter}
          </span>
        )}
      </button>
    )
  }

  return (
    <div>
      <div style={{ padding: '2px 4px 6px' }}>
        <div style={{ position: 'relative' }}>
          <Search
            size={11}
            style={{
              position: 'absolute',
              left: 7,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--ide-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="ide-field ide-field-search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="过滤路径…"
          />
        </div>
      </div>
      {entries.length === 0 ? (
        <div className="ide-tw-empty">这个修订里还没有文件</div>
      ) : (
        <>
          {tree.folders.map((folder) => renderFolder(folder, 0))}
          {tree.files.map((entry) => renderFile(entry, 0))}
        </>
      )}
    </div>
  )
}
