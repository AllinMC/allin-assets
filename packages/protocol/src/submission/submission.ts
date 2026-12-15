import { z } from 'zod'
import { sha256Schema, ulidSchema } from '../common'
import { revisionSchema } from '../repo'

/** 审批单状态：draft → in_review → approved → merged / rejected */
export const submissionStatusSchema = z.enum([
  'draft',
  'in_review',
  'approved',
  'rejected',
  'merged',
])
export type SubmissionStatus = z.infer<typeof submissionStatusSchema>

/** 审批单里单条变更的动作 */
export const submissionChangeActionSchema = z.enum(['add', 'modify', 'delete'])

/** 审批单里的一条变更 */
export const submissionChangeSchema = z.object({
  path: z.string().min(1),
  action: submissionChangeActionSchema,
  sha256: sha256Schema.optional(),
})

/** 创建审批单（提交）请求 */
export const createSubmissionRequestSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  baseRevision: z.number().int().nonnegative(),
  changes: z.array(submissionChangeSchema).min(1),
})

/** 评审结论 */
export const reviewVerdictSchema = z.enum(['approve', 'reject'])

/** 提交评审请求 */
export const reviewRequestSchema = z.object({
  verdict: reviewVerdictSchema,
  comment: z.string().optional(),
})

/** 审批单（响应） */
export const submissionSchema = z.object({
  id: ulidSchema,
  repoId: ulidSchema,
  authorId: ulidSchema,
  title: z.string(),
  description: z.string().optional(),
  status: submissionStatusSchema,
  baseRevision: z.number().int(),
  createdAt: z.string(),
})

/** 审批单详情（含变更列表） */
export const submissionWithChangesSchema = submissionSchema.extend({
  changes: z.array(submissionChangeSchema),
})

/** 合并审批单的响应（新生成的修订 + 更新后的审批单） */
export const mergeSubmissionResponseSchema = z.object({
  revision: revisionSchema,
  submission: submissionSchema,
})

/** 评审记录（响应） */
export const reviewSchema = z.object({
  id: ulidSchema,
  submissionId: ulidSchema,
  reviewerId: ulidSchema,
  verdict: reviewVerdictSchema,
  comment: z.string().optional(),
  createdAt: z.string(),
})
