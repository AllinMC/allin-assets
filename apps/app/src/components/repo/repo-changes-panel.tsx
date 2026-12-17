import type { DiffEntry } from '@allin-assets/api-client'
import { Badge, Button, cn } from '@allin-assets/ui'
import { ACTION_META, formatBytes } from '@/lib/format'

/** 底部工具窗口：一次修订/提交对应的文件变更列表 */
export function RepoChangesPanel({
  entries,
  selectedPath,
  onPick,
  onOpen,
}: {
  entries: DiffEntry[]
  selectedPath: string | null
  onPick: (entry: DiffEntry) => void
  onOpen?: (entry: DiffEntry) => void
}) {
  if (entries.length === 0) {
    return <div className="ide-empty-pane">这次修订没有文件变更</div>
  }
  return (
    <div>
      {entries.map((entry) => (
        <Button
          key={entry.path}
          type="button"
          variant="ghost"
          className={cn('ide-chg-row', selectedPath === entry.path && 'on')}
          onClick={() => onPick(entry)}
          onDoubleClick={() => onOpen?.(entry)}
        >
          <Badge variant="outline" className={ACTION_META[entry.action].className}>
            {ACTION_META[entry.action].letter}
          </Badge>
          <span className="ide-mono">{entry.path}</span>
          <span className="ide-grow" />
          <span className="ide-chg-stat ide-muted">
            {entry.before ? formatBytes(entry.before.size) : '—'} →{' '}
            {entry.after ? formatBytes(entry.after.size) : '—'}
          </span>
        </Button>
      ))}
    </div>
  )
}
