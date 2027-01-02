import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Download, Eye, FileText, FolderOpen, Lock, X } from 'lucide-react'
import { toast } from 'sonner'
import { objectUrl, type TreeEntry } from '@allin-assets/api-client'

function basename(path: string): string {
  return path.split('/').pop() ?? path
}

/**
 * 资源右键菜单：支持单个 / 多选素材，以及文件夹右键（打开 / 复制路径 / 全选）。
 * 右键未选中项会自动单选，右键已选中项保留多选；菜单固定定位在视口内。
 */
export function AssetContextMenu({
  open,
  x,
  y,
  org,
  repo,
  entries,
  primaryEntry,
  folderPath,
  mode,
  onOpen,
  onDetails,
  onLock,
  onSelectAll,
  onClearSelection,
  onClose,
}: {
  open: boolean
  x: number
  y: number
  org: string
  repo: string
  entries: TreeEntry[]
  primaryEntry: TreeEntry | null
  folderPath?: string | null
  mode: 'overview' | 'workspace'
  onOpen: () => void
  onDetails?: () => void
  onLock?: () => void
  onSelectAll?: () => void
  onClearSelection: () => void
  onClose: () => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })
  const isFolder = !!folderPath
  const count = entries.length

  useLayoutEffect(() => {
    if (!open) return
    const menu = menuRef.current
    const width = menu?.offsetWidth ?? 232
    const height = menu?.offsetHeight ?? 280
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - height - 8)),
    })
  }, [open, x, y, entries.length, folderPath])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      onClose()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [onClose, open])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => menuRef.current?.focus({ preventScroll: true }), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  if (!open || (!primaryEntry && !folderPath)) return null

  const copyPaths = () => {
    const paths = folderPath ? [folderPath] : entries.map((entry) => entry.path)
    if (paths.length === 0) {
      onClose()
      return
    }
    navigator.clipboard
      .writeText(paths.join('\n'))
      .then(() => toast.success(paths.length > 1 ? `已复制 ${paths.length} 个路径` : '已复制路径'))
      .catch(() => toast.error('复制失败'))
      .finally(onClose)
  }

  const copySha = () => {
    const shas = entries.map((entry) => entry.sha256)
    if (shas.length === 0) {
      onClose()
      return
    }
    navigator.clipboard
      .writeText(shas.join('\n'))
      .then(() =>
        toast.success(shas.length > 1 ? `已复制 ${shas.length} 个 SHA-256` : '已复制 SHA-256'),
      )
      .catch(() => toast.error('复制失败'))
      .finally(onClose)
  }

  const download = () => {
    if (isFolder) return
    for (const entry of entries) {
      const anchor = document.createElement('a')
      anchor.href = objectUrl(org, repo, entry.sha256)
      anchor.download = basename(entry.path)
      anchor.rel = 'noopener'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    }
    toast.success(count > 1 ? `已开始下载 ${count} 个文件` : '已开始下载')
    onClose()
  }

  const run = (action: () => void) => {
    action()
    onClose()
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[role="menuitem"]:not(:disabled)',
      ) ?? [],
    )
    if (buttons.length === 0) return
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'ArrowDown'
        ? (index + 1 + buttons.length) % buttons.length
        : (index - 1 + buttons.length) % buttons.length
    buttons[next]?.focus()
  }

  const title = isFolder
    ? basename(folderPath!)
    : count > 1
      ? `已选择 ${count} 项`
      : basename(primaryEntry!.path)
  const subtitle = isFolder
    ? `/${folderPath} · 文件夹`
    : count > 1
      ? '右键操作将应用于已选素材'
      : `/${primaryEntry!.path}`

  return createPortal(
    <div
      ref={menuRef}
      className="acm-menu"
      role="menu"
      aria-label={isFolder ? '文件夹操作' : '素材操作'}
      tabIndex={-1}
      style={{ left: pos.left, top: pos.top }}
      onKeyDown={handleKeyDown}
    >
      <div className="acm-head">
        <div className="acm-title">
          <b>{title}</b>
          <span>{subtitle}</span>
        </div>
        {!isFolder && count > 1 && (
          <button
            type="button"
            className="acm-clear"
            aria-label="清除选择"
            title="清除选择"
            onClick={() => run(onClearSelection)}
          >
            <X size={12} />
          </button>
        )}
      </div>

      <button type="button" role="menuitem" className="acm-item" onClick={() => run(onOpen)}>
        {isFolder ? <FolderOpen size={13} /> : <Eye size={13} />}
        {isFolder
          ? mode === 'workspace'
            ? '打开文件夹'
            : '在工作台打开'
          : mode === 'workspace'
            ? '打开预览'
            : '在工作台打开'}
      </button>
      {!isFolder && onDetails && (
        <button type="button" role="menuitem" className="acm-item" onClick={() => run(onDetails)}>
          <FileText size={13} /> 在详情面板查看
        </button>
      )}

      <div className="acm-divider" role="separator" />

      <button type="button" role="menuitem" className="acm-item" onClick={copyPaths}>
        <Copy size={13} /> {!isFolder && count > 1 ? `复制 ${count} 个路径` : '复制路径'}
      </button>
      {!isFolder && entries.length > 0 && (
        <button type="button" role="menuitem" className="acm-item" onClick={copySha}>
          <Copy size={13} /> {count > 1 ? `复制 ${count} 个 SHA-256` : '复制 SHA-256'}
        </button>
      )}
      {!isFolder && entries.length > 0 && (
        <button type="button" role="menuitem" className="acm-item" onClick={download}>
          <Download size={13} /> {count > 1 ? `下载 ${count} 个文件` : '下载'}
        </button>
      )}
      {onSelectAll && (
        <button type="button" role="menuitem" className="acm-item" onClick={() => run(onSelectAll)}>
          <Check size={13} /> 全选当前列表
        </button>
      )}

      {!isFolder && onLock && (
        <>
          <div className="acm-divider" role="separator" />
          <button type="button" role="menuitem" className="acm-item" onClick={() => run(onLock)}>
            <Lock size={13} /> 管理文件锁…
          </button>
        </>
      )}

      {!isFolder && count > 1 && (
        <>
          <div className="acm-divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="acm-item acm-danger"
            onClick={() => run(onClearSelection)}
          >
            <X size={13} /> 清除选择
          </button>
        </>
      )}
    </div>,
    document.body,
  )
}
