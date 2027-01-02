import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Check, Copy, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@allin-assets/ui'
import { parseRepoAddress, type RepoAddressTarget } from '@/lib/address-nav'

/**
 * 可编辑地址栏：
 * - 默认展示路径面包屑，双击或点击编辑按钮进入编辑
 * - Ctrl/⌘+L（或 Alt+D）可快捷聚焦编辑
 * - 输入相对路径 / /assets/... / /staging/... / 完整 URL 后 Enter 跳转，Esc 取消
 */
export function EditableAddressBar({
  org,
  repo,
  scope,
  dir,
  onJump,
  onCopy,
  title,
  children,
}: {
  org: string
  repo: string
  scope: 'assets' | 'staging'
  dir: string
  onJump: (target: RepoAddressTarget) => void
  onCopy?: () => void
  title?: string
  children: ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const display = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const crumbs = display.current?.querySelector<HTMLElement>('.ide-crumbs')
    if (!crumbs) return
    const reveal = () => {
      crumbs.scrollLeft = crumbs.scrollWidth
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(crumbs)
    reveal()
    return () => observer.disconnect()
  }, [dir, editing, repo])
  const addressValue = `/${scope}${dir ? `/${dir}` : ''}`

  useEffect(() => {
    if (!editing) return
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [editing])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      const shortcut =
        (key === 'l' && (event.metaKey || event.ctrlKey)) || (key === 'd' && event.altKey)
      if (!shortcut) return
      if (document.querySelector('[role="dialog"]')) return
      event.preventDefault()
      if (editing) {
        inputRef.current?.focus()
        inputRef.current?.select()
        return
      }
      setDraft(addressValue)
      setEditing(true)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [addressValue, editing])

  function beginEdit() {
    setDraft(addressValue)
    setEditing(true)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const target = parseRepoAddress(draft, { org, repo, scope })
    if (!target) {
      toast.error('无效的地址路径')
      return
    }
    setEditing(false)
    onJump(target)
  }

  return (
    <div
      className={cn('win-address ws-address', editing && 'editing')}
      aria-label="地址栏"
      title={
        editing
          ? '输入路径后按 Enter 跳转，Esc 取消'
          : `${title ? `${title} · ` : ''}双击编辑，Ctrl/⌘+L 快捷编辑`
      }
      onDoubleClick={(event) => {
        if (editing) return
        event.preventDefault()
        beginEdit()
      }}
      onClickCapture={(event) => {
        if (!editing && event.detail > 1 && (event.target as HTMLElement).closest('button')) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
    >
      {editing ? (
        <form
          className="ws-address-edit"
          onSubmit={handleSubmit}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setEditing(false)
            }
          }}
        >
          <input
            ref={inputRef}
            className="ws-address-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                setEditing(false)
              }
            }}
            placeholder={
              scope === 'staging' ? '/staging/models 或 /assets' : '/assets/models 或 /staging'
            }
            aria-label="编辑地址"
            spellCheck={false}
          />
          <button
            type="submit"
            className="ws-address-action"
            aria-label="跳转到地址"
            title="跳转（Enter）"
          >
            <Check size={12} />
          </button>
        </form>
      ) : (
        <>
          <div ref={display} className="ws-address-display">
            {children}
          </div>
          {onCopy && (
            <button
              type="button"
              className="ws-address-copy"
              onClick={onCopy}
              aria-label="复制当前地址"
              title="复制当前地址"
            >
              <Copy size={12} />
            </button>
          )}
          <button
            type="button"
            className="ws-address-copy ws-address-edit-btn"
            onClick={beginEdit}
            aria-label="编辑当前地址"
            title="编辑地址（双击或 Ctrl/⌘+L）"
          >
            <Pencil size={12} />
          </button>
        </>
      )}
    </div>
  )
}
