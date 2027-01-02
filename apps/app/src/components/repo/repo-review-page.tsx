import { Inbox } from 'lucide-react'
import type { SubmissionDetail } from '@allin-assets/api-client'
import { Button } from '@allin-assets/ui'
import { RepoReviewView } from '@/components/repo/repo-review-view'

/** 审批中心：审批详情与评审操作（审批列表由底部「审批」面板承担） */
export function RepoReviewPage({
  org,
  repo,
  authorNames,
  detail,
  loading,
  error,
  canReview,
  filePath,
  dirPath,
  onLocationChange,
  onRefresh,
}: {
  org: string
  repo: string
  authorNames: Map<string, string>
  detail: SubmissionDetail | null | undefined
  loading: boolean
  error: string | null
  canReview: boolean
  filePath?: string | null
  dirPath?: string | null
  onLocationChange?: (dir: string, file: string | null) => void
  onRefresh: () => void
}) {
  return (
    <div className="ws-version-page ws-review-page">
      <section className="ws-vp-detail">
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
              onRefresh={onRefresh}
            />
          ) : (
            <div className="ws-vp-state">
              <Inbox size={24} />
              <b>选择审批单查看详情</b>
              <span>从底部「审批」面板选择审批单查看变更、评审记录并处理审批。</span>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
