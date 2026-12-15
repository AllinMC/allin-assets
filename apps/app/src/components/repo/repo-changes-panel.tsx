import type { DiffEntry } from '@allin-assets/api-client'
import { ACTION_META, formatBytes } from '@/lib/format'
import { cn } from '@allin-assets/ui'

/** 底部工具窗口：一次修订/提交对应的文件变更列表 */
export function RepoChangesPanel({
  entries,
  selectedPath,
  onPick,
}: {
  entries: DiffEntry[]
  selectedPath: string | null
  onPick: (entry: DiffEntry) => void
}) {
  if (entries.length === 0) {
    return <div className="ide-empty-pane">这次修订没有文件变更</div>
  }
  return (
    <div>
      {entries.map((entry) => (
        <button
          key={entry.path}
          className={cn('ide-chg-row', selectedPath === entry.path && 'on')}
          onClick={() => onPick(entry)}
        >
          <span className={ACTION_META[entry.action].className}>
            {ACTION_META[entry.action].letter}
          </span>
          <span className="ide-mono">{entry.path}</span>
          <span className="ide-grow" />
          <span className="ide-chg-stat ide-muted">
            {entry.before ? formatBytes(entry.before.size) : '—'} →{' '}
            {entry.after ? formatBytes(entry.after.size) : '—'}
          </span>
        </button>
      ))}
    </div>
  )
}
