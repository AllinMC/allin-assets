import type { DiffEntry, Revision, TreeEntry } from '@allin-assets/api-client'
import { formatTime } from '@/lib/format'
import { FilePreview } from '@/components/repo/file-preview'

function toTreeEntry(
  path: string,
  part: { sha256: string; size: number } | null,
): TreeEntry | null {
  if (!part) return null
  return { path, kind: 'file', sha256: part.sha256, size: part.size }
}

function Pane({
  label,
  path,
  entry,
  missingText,
  org,
  repo,
}: {
  label: string
  path: string
  entry: TreeEntry | null
  missingText: string
  org: string
  repo: string
}) {
  return (
    <div className="ide-diff-pane">
      <div className="ide-pane-head">
        <span className="ide-pane-label">{label}</span>
        <span className="ide-mono">{path}</span>
      </div>
      <div className="ide-pane-body">
        {entry ? (
          <FilePreview org={org} repo={repo} entry={entry} compact />
        ) : (
          <div className="ide-diff-empty">{missingText}</div>
        )}
      </div>
    </div>
  )
}

/** 提交详情视图（中央编辑区）：提交信息 + 选中变更文件的新旧对比 */
export function RepoCommitView({
  org,
  repo,
  commit,
  authorName,
  entries,
  selected,
}: {
  org: string
  repo: string
  commit: Revision
  authorName: string
  entries: DiffEntry[]
  selected: DiffEntry | null
}) {
  const prevLabel = `r${Math.max(commit.number - 1, 0)}`
  const nextLabel = `r${commit.number}`

  return (
    <div className="ide-commit">
      <div className="ide-commit-head">
        <h2>
          r{commit.number} · {commit.message || '（无提交说明）'}
        </h2>
        <div className="ide-commit-meta">
          提交人 {authorName} · {formatTime(commit.createdAt)} · {entries.length} 个文件变更
        </div>
      </div>

      {!selected ? (
        <div className="ide-diff-empty">
          <div>
            {entries.length === 0 ? '这次提交没有文件变更' : '在底部“变更”列表中选择文件查看对比'}
          </div>
        </div>
      ) : (
        <div className="ide-diff-cols">
          <Pane
            label={`${prevLabel} · 旧`}
            path={selected.path}
            entry={toTreeEntry(selected.path, selected.before)}
            missingText={
              selected.action === 'add' ? '（新增文件，旧版本不存在）' : '（旧版本不存在）'
            }
            org={org}
            repo={repo}
          />
          <Pane
            label={`${nextLabel} · 新`}
            path={selected.path}
            entry={toTreeEntry(selected.path, selected.after)}
            missingText={selected.action === 'delete' ? '（文件已删除）' : '（新版本不存在）'}
            org={org}
            repo={repo}
          />
        </div>
      )}
    </div>
  )
}
