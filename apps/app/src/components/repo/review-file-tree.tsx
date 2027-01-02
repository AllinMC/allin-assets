import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Folder, FolderOpen } from 'lucide-react'
import type { SubmissionChange } from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'
import { FileTypeIcon } from '@/components/repo/file-type-icon'
import { ACTION_META } from '@/lib/format'
import {
  buildReviewFileTree,
  collectReviewFolderPaths,
  type ReviewFileNode,
} from '@/lib/review-files'

/** 侧栏审批文件树：展示当前审批单的目录与文件，支持单节点折叠与全部展开 / 全部收缩 */
export function ReviewFileTree({
  changes,
  selectedPath,
  selectedDir,
  onSelectFile,
  onSelectDir,
  emptyText = '当前审批单没有变更文件',
}: {
  changes: SubmissionChange[]
  selectedPath: string | null
  selectedDir: string | null
  onSelectFile: (path: string) => void
  onSelectDir: (path: string) => void
  emptyText?: string
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const tree = useMemo(() => buildReviewFileTree(changes), [changes])
  const folderPaths = useMemo(() => collectReviewFolderPaths(tree), [tree])

  const toggle = (path: string) => {
    setCollapsed((state) => ({ ...state, [path]: !state[path] }))
  }

  const expandAll = () => setCollapsed({})

  const collapseAll = () => {
    setCollapsed(Object.fromEntries(folderPaths.map((path) => [path, true])))
  }

  const renderNode = (node: ReviewFileNode, depth: number) => {
    if (node.kind === 'folder') {
      const isCollapsed = !!collapsed[node.path]
      const children = node.children ?? []
      return (
        <div key={`folder:${node.path}`}>
          <div className="ws-tree-line">
            <button
              type="button"
              className={cn('win-nav-item ws-tree-row', selectedDir === node.path && 'sel')}
              style={{ paddingLeft: 8 + depth * 13 }}
              onClick={() => {
                if (isCollapsed) toggle(node.path)
                onSelectDir(node.path)
              }}
              title={node.path}
            >
              <span
                className="win-tree-chev"
                onClick={(event) => {
                  event.stopPropagation()
                  toggle(node.path)
                }}
              >
                {isCollapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
              </span>
              {isCollapsed ? (
                <Folder size={14} className="win-ic folder" />
              ) : (
                <FolderOpen size={14} className="win-ic folder" />
              )}
              <span className="win-nav-label">{node.name}</span>
              <span className="win-nav-meta">{node.fileCount ?? 0}</span>
            </button>
          </div>
          {!isCollapsed && children.map((child) => renderNode(child, depth + 1))}
        </div>
      )
    }

    const action = node.action ? ACTION_META[node.action] : null
    return (
      <div key={`file:${node.path}`} className="ws-tree-line">
        <button
          type="button"
          className={cn(
            'win-nav-item ws-tree-row ws-review-tree-file',
            selectedPath === node.path && 'sel',
          )}
          style={{ paddingLeft: 8 + depth * 13 }}
          onClick={() => onSelectFile(node.path)}
          title={action ? `${node.path} · ${action.label}` : node.path}
        >
          <span className="win-tree-chev" />
          <FileTypeIcon path={node.path} size={14} />
          <span className="win-nav-label">{node.name}</span>
          {action && (
            <span className={action.className} title={action.label}>
              {action.letter}
            </span>
          )}
        </button>
      </div>
    )
  }

  return (
    <div className="ws-review-file-tree">
      <div className="ws-review-tree-actions">
        <button type="button" className="ws-review-tree-action" onClick={expandAll}>
          全部展开
        </button>
        <button type="button" className="ws-review-tree-action" onClick={collapseAll}>
          全部收缩
        </button>
      </div>
      <nav className="win-nav ws-tree" aria-label="审批变更文件树">
        {tree.length === 0 ? (
          <div className="win-nav-empty">{emptyText}</div>
        ) : (
          tree.map((node) => renderNode(node, 0))
        )}
      </nav>
    </div>
  )
}
