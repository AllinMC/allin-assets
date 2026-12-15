import type { SubmissionStatus } from '@allin-assets/protocol'

/**
 * 审批单状态机：
 * draft → in_review → approved → merged
 *                   ↘ rejected（作者修改后另建新审批单重新提交）
 */
const TRANSITIONS: Record<SubmissionStatus, readonly SubmissionStatus[]> = {
  draft: ['in_review'],
  in_review: ['approved', 'rejected'],
  approved: ['merged'],
  rejected: [],
  merged: [],
}

/** 是否允许从 from 迁移到 to */
export function canTransition(from: SubmissionStatus, to: SubmissionStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

/** 评审结论对应的目标状态 */
export function statusAfterReview(verdict: 'approve' | 'reject'): SubmissionStatus {
  return verdict === 'approve' ? 'approved' : 'rejected'
}
