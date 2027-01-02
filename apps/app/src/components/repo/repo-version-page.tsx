import { useState } from 'react'
import {
  ExternalLink,
  GitBranch,
  PanelRight,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react'
import type { DiffEntry, Revision, TreeEntry } from '@allin-assets/api-client'
import { Button, ToolWindow, cn } from '@allin-assets/ui'
import { FilePreview } from '@/components/repo/file-preview'
import { FileTypeIcon } from '@/components/repo/file-type-icon'
import { RepoCommitView } from '@/components/repo/repo-commit-view'
import { RepoDetailPanel } from '@/components/repo/repo-detail-panel'
import { ResizableDetailDock } from '@/components/repo/repo-detail-dock'
import { ACTION_META, fileTypeLabel, formatBytes, formatTime } from '@/lib/format'

function shortId(id: string): string {
  return id.slice(0, 8)
}

/** 版本管理页：左侧线性修订历史，中间提交详情与新旧对比，右侧可收缩预览详情 */
export function RepoVersionPage({
  org,
  repo,
  revisions,
  latest,
  viewRev,
  historical,
  authorNames,
  entries,
  loading,
  error,
  canUpload,
  onSelectRevision,
  onBackLatest,
  onRefresh,
  onUpload,
  onViewFiles,
  onPreviewWindow,
}: {
  org: string
  repo: string
  revisions: Revision[]
  latest: number
  viewRev: number
  historical: boolean
  authorNames: Map<string, string>
  entries: DiffEntry[]
  loading: boolean
  error: string | null
  canUpload: boolean
  onSelectRevision: (number: number) => void
  onBackLatest: () => void
  onRefresh: () => void
  onUpload: () => void
  onViewFiles: (number: number) => void
  onPreviewWindow?: (entry: TreeEntry) => void
}) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const sortedRevisions = [...revisions].sort((a, b) => b.number - a.number)
  const viewRevision = sortedRevisions.find((item) => item.number === viewRev) ?? null
  const selected =
    (selectedPath ? entries.find((entry) => entry.path === selectedPath) : null) ??
    entries[0] ??
    null
  const previewPart = selected
    ? selected.action === 'delete'
      ? selected.before
      : (selected.after ?? selected.before)
    : null
  const previewEntry: TreeEntry | null =
    selected && previewPart
      ? {
          path: selected.path,
          kind: 'file',
          sha256: previewPart.sha256,
          size: previewPart.size,
        }
      : null

  return (
    <div className="ws-version-page">
      <aside className="ws-vp-side" aria-label="版本历史">
        <div className="ws-vp-side-head">
          <div className="ws-vp-side-title">
            <GitBranch size={13} />
            <b>版本历史</b>
            <span className="ws-vp-branch">main</span>
          </div>
          <span className="ws-vp-count">{sortedRevisions.length} 个修订</span>
        </div>
        <div className="ws-vp-log" role="listbox" aria-label="修订列表">
          {sortedRevisions.length === 0 ? (
            <div className="ws-vp-log-empty">还没有修订记录</div>
          ) : (
            sortedRevisions.map((item) => {
              const active = item.number === viewRev
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={cn('ws-vp-log-row', active && 'on')}
                  onClick={() => onSelectRevision(item.number)}
                >
                  <span className="ws-vp-log-rail" aria-hidden="true">
                    <span className="ws-vp-log-dot" />
                  </span>
                  <span className="ws-vp-log-body">
                    <span className="ws-vp-log-top">
                      <span className="ws-vp-log-rev">r{item.number}</span>
                      <span className="ws-vp-log-msg">
                        {item.message?.trim() || '（无提交说明）'}
                      </span>
                      {item.number === latest && <span className="ws-vp-chip live">主线</span>}
                      {active && item.number !== latest && (
                        <span className="ws-vp-chip viewing">查看中</span>
                      )}
                    </span>
                    <span className="ws-vp-log-meta">
                      <span>{authorNames.get(item.authorId) ?? shortId(item.authorId)}</span>
                      <span>{formatTime(item.createdAt)}</span>
                    </span>
                  </span>
                </button>
              )
            })
          )}
        </div>
        <div className="ws-vp-side-foot">点击修订查看提交详情与新旧文件对比；历史修订只读。</div>
      </aside>

      <section className="ws-vp-detail">
        <div className="ws-vp-detail-bar">
          <div className="ws-vp-crumb">
            <span>提交详情</span>
            <span className="csep">›</span>
            <b>r{viewRev}</b>
            {viewRev === latest && latest > 0 ? (
              <span className="ws-vp-status live">当前主线</span>
            ) : viewRev > 0 ? (
              <span className="ws-vp-status history">历史快照 · 只读</span>
            ) : null}
          </div>
          <span className="ide-grow" />
          {historical && latest > 0 && (
            <Button type="button" variant="outline" size="xs" onClick={onBackLatest}>
              <RotateCcw size={12} /> 回到主线 r{latest}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onRefresh}
            aria-label="刷新版本数据"
            title="刷新版本数据"
          >
            <RefreshCw size={13} />
          </Button>
          {canUpload && (
            <Button type="button" size="xs" onClick={onUpload}>
              <Upload size={12} /> 上传并提交
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setDetailsOpen((open) => !open)}
            aria-label={detailsOpen ? '收起预览面板' : '展开预览面板'}
            aria-pressed={detailsOpen}
            title={detailsOpen ? '收起预览面板' : '展开预览面板'}
          >
            {detailsOpen ? <PanelRightClose size={15} /> : <PanelRight size={15} />}
          </Button>
        </div>

        {loading ? (
          <div className="ws-vp-state">正在加载提交详情与文件差异…</div>
        ) : error ? (
          <div className="ws-vp-state">
            <span>加载失败：{error}</span>
            <Button type="button" variant="outline" size="xs" onClick={onRefresh}>
              重试
            </Button>
          </div>
        ) : viewRevision ? (
          <RepoCommitView
            org={org}
            repo={repo}
            commit={viewRevision}
            authorName={authorNames.get(viewRevision.authorId) ?? shortId(viewRevision.authorId)}
            entries={entries}
            selected={selected}
            onSelect={(entry) => setSelectedPath(entry.path)}
            onViewFiles={() => onViewFiles(viewRevision.number)}
            onPreviewWindow={onPreviewWindow}
          />
        ) : (
          <div className="ws-vp-state">
            <GitBranch size={24} />
            <b>仓库还没有修订记录</b>
            <span>上传并提交第一份素材，审批通过并合并后会生成 r1。</span>
            {canUpload && (
              <Button type="button" size="sm" onClick={onUpload}>
                <Upload size={13} /> 上传并提交
              </Button>
            )}
          </div>
        )}
      </section>

      {detailsOpen && (
        <ResizableDetailDock storageKey={`allin:detail-width:${org}/${repo}`}>
          <ToolWindow
            side="right"
            title="详情"
            actions={
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setDetailsOpen(false)}
                aria-label="收起预览面板"
                title="收起预览面板"
              >
                <PanelRightClose size={14} />
              </Button>
            }
          >
            <RepoDetailPanel
              actions={
                previewEntry && onPreviewWindow ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onPreviewWindow(previewEntry)}
                    aria-label="窗口预览"
                    title="窗口预览"
                  >
                    <ExternalLink size={14} />
                  </Button>
                ) : undefined
              }
              preview={
                previewEntry ? (
                  <FilePreview org={org} repo={repo} entry={previewEntry} compact />
                ) : (
                  <div className="ide-tw-empty">该文件在修订 r{viewRev} 中不存在</div>
                )
              }
              icon={selected ? <FileTypeIcon path={selected.path} size={16} /> : undefined}
              name={selected ? (selected.path.split('/').pop() ?? selected.path) : undefined}
              info={
                selected
                  ? [
                      { label: '类型', value: fileTypeLabel(selected.path) },
                      {
                        label: '大小',
                        value: selected.after
                          ? formatBytes(selected.after.size)
                          : selected.before
                            ? formatBytes(selected.before.size)
                            : '—',
                      },
                      { label: '提交动作', value: ACTION_META[selected.action].label },
                      { label: '修订', value: `r${viewRev}` },
                      {
                        label: '位置',
                        value: selected.path.includes('/')
                          ? selected.path.slice(0, selected.path.lastIndexOf('/'))
                          : '仓库根目录',
                      },
                      {
                        label: 'SHA-256',
                        value: previewEntry ? `${previewEntry.sha256.slice(0, 16)}…` : '—',
                      },
                    ]
                  : []
              }
              extra={
                selected ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => onViewFiles(viewRev)}
                  >
                    查看此版本文件
                  </Button>
                ) : undefined
              }
              empty={!selected ? <span>选择变更文件查看预览与属性</span> : undefined}
            />
          </ToolWindow>
        </ResizableDetailDock>
      )}
      {!detailsOpen && (
        <button
          type="button"
          className="ws-dock-reopen"
          onClick={() => setDetailsOpen(true)}
          aria-label="展开预览面板"
          title="展开预览面板"
        >
          <PanelRightOpen size={15} />
          <span>预览</span>
        </button>
      )}
    </div>
  )
}
