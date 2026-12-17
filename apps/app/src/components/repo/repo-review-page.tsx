import { Inbox, RefreshCw } from 'lucide-react'
import type { Submission, SubmissionDetail } from '@allin-assets/api-client'
import { Button } from '@allin-assets/ui'
import { RepoReviewQueue } from '@/components/repo/repo-review-queue'
import { RepoReviewView } from '@/components/repo/repo-review-view'

/** 审批中心：左侧审批单队列，右侧审批详情与评审操作 */
export function RepoReviewPage({
  org,
  repo,
  submissions,
  selectedId,
  authorNames,
  detail,
  loading,
  error,
  canReview,
  filePath,
  dirPath,
  onLocationChange,
  onSelect,
  onRefresh,
}: {
  org: string
  repo: string
  submissions: Submission[]
  selectedId: string | null
  authorNames: Map<string, string>
  detail: SubmissionDetail | null | undefined
  loading: boolean
  error: string | null
  canReview: boolean
  filePath?: string | null
  dirPath?: string | null
  onLocationChange?: (dir: string, file: string | null) => void
  onSelect: (id: string) => void
  onRefresh: () => void
}) {
  const pendingCount = submissions.filter((item) => item.status === 'in_review').length
  const selected = selectedId ? (submissions.find((item) => item.id === selectedId) ?? null) : null

  return (
    <div className="ws-version-page ws-review-page">
      <aside className="ws-vp-side" aria-label="审批列表">
        <div className="ws-vp-side-head">
          <div className="ws-vp-side-title">
            <Inbox size={13} />
            <b>审批</b>
          </div>
          <span className="ws-vp-count">{pendingCount} 待处理</span>
        </div>
        <div className="ws-review-queue">
          <RepoReviewQueue
            submissions={submissions}
            selectedId={selectedId}
            authorNames={authorNames}
            onSelect={onSelect}
          />
        </div>
        <div className="ws-vp-side-foot">选择审批单查看变更目录与内容预览，并完成评审与合并。</div>
      </aside>

      <section className="ws-vp-detail">
        <div className="ws-vp-detail-bar">
          <div className="ws-vp-crumb">
            <span>审批中心</span>
            <span className="csep">›</span>
            <b>{selected ? `#${selected.id.slice(0, 8)}` : '审批单'}</b>
          </div>
          <span className="ide-grow" />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onRefresh}
            aria-label="刷新审批单"
            title="刷新审批单"
          >
            <RefreshCw size={13} />
          </Button>
        </div>
        <div className="ws-review-detail-scroll">
          {loading ? (
            <div className="ws-vp-state">正在加载审批单…</div>
          ) : error ? (
            <div className="ws-vp-state">
              <span>加载失败：{error}</span>
              <Button type="button" variant="outline" size="xs" onClick={onRefresh}>
                重试
              </Button>
            </div>
          ) : detail ? (
            <RepoReviewView
              key={detail.submission.id}
              org={org}
              repo={repo}
              detail={detail}
              canReview={canReview}
              memberNames={authorNames}
              filePath={filePath}
              dirPath={dirPath}
              onLocationChange={onLocationChange}
            />
          ) : (
            <div className="ws-vp-state">
              <Inbox size={24} />
              <b>选择审批单查看详情</b>
              <span>从左侧列表选择审批单查看变更、评审记录并处理审批。</span>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
