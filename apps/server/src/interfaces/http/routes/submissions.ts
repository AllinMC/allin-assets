import { Hono } from 'hono'
import {
  createSubmissionRequestSchema,
  reviewRequestSchema,
  submissionStatusSchema,
} from '@allin-assets/protocol'
import type { SubmissionStatus } from '@allin-assets/protocol'
import { hasPermission } from '../../../domain/org/permissions'
import { getOrgMembership } from '../../../application/org/membership'
import { getRepoBySlug } from '../../../application/repo/repo'
import {
  createReview,
  createSubmission,
  getSubmissionDetail,
  listSubmissions,
  mergeSubmission,
} from '../../../application/submission/submission'
import type { AppDb } from '../../../infrastructure/db/client'
import { getAuthUser } from '../auth-context'
import { apiError } from '../http-error'

/** 审批单（提交与合并）路由（挂载在 /api/v1/orgs） */
export function submissionRoutes(db: AppDb) {
  const app = new Hono()

  // 创建审批单（提交）
  app.post('/:org/repos/:repo/submissions', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.write'))
      return apiError(c, 403, 'FORBIDDEN', '无权提交')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const parsed = createSubmissionRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const result = createSubmission(db, { repo, authorId: user.id, ...parsed.data })
    if (result.status === 'validation') return apiError(c, 422, 'VALIDATION_FAILED', result.message)
    if (result.status === 'conflict') return apiError(c, 409, 'CONFLICT', result.message)
    return c.json({ submission: result.submission }, 201)
  })

  // 审批单列表（可按 status 过滤）
  app.get('/:org/repos/:repo/submissions', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const statusQuery = c.req.query('status')
    let status: SubmissionStatus | undefined
    if (statusQuery) {
      const parsed = submissionStatusSchema.safeParse(statusQuery)
      if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', 'status 不合法')
      status = parsed.data
    }
    return c.json({ items: listSubmissions(db, repo.id, status) })
  })

  // 审批单详情（含变更列表）
  app.get('/:org/repos/:repo/submissions/:id', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'repo.read'))
      return apiError(c, 403, 'FORBIDDEN', '无权查看仓库')

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const detail = getSubmissionDetail(db, repo.id, c.req.param('id'))
    if (!detail) return apiError(c, 404, 'NOT_FOUND', '审批单不存在')
    return c.json(detail)
  })

  // 评审（approve / reject）：仅 in_review 状态可评审
  app.post('/:org/repos/:repo/submissions/:id/reviews', async (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'submission.review')) {
      return apiError(c, 403, 'FORBIDDEN', '无权评审')
    }

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const parsed = reviewRequestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return apiError(c, 422, 'VALIDATION_FAILED', '请求体校验失败')

    const result = createReview(db, repo, {
      submissionId: c.req.param('id'),
      reviewerId: user.id,
      verdict: parsed.data.verdict,
      comment: parsed.data.comment,
    })
    if (result.status === 'not-found') return apiError(c, 404, 'NOT_FOUND', '审批单不存在')
    if (result.status === 'conflict') return apiError(c, 409, 'CONFLICT', result.message)
    return c.json({ review: result.review, submission: result.submission })
  })

  // 合并审批单（仅已通过且基线 = 最新）
  app.post('/:org/repos/:repo/submissions/:id/merge', (c) => {
    const user = getAuthUser(c, db)
    if (!user) return apiError(c, 401, 'UNAUTHENTICATED', '未登录')

    const membership = getOrgMembership(db, user.id, c.req.param('org'))
    if (!membership) return apiError(c, 404, 'NOT_FOUND', '组织不存在')
    if (!hasPermission(membership.role, 'submission.review')) {
      return apiError(c, 403, 'FORBIDDEN', '无权合入审批单')
    }

    const repo = getRepoBySlug(db, membership.org.id, c.req.param('repo'))
    if (!repo) return apiError(c, 404, 'NOT_FOUND', '仓库不存在')

    const result = mergeSubmission(db, repo, c.req.param('id'), user.id)
    if (result.status === 'not-found') return apiError(c, 404, 'NOT_FOUND', '审批单不存在')
    if (result.status === 'conflict') return apiError(c, 409, 'CONFLICT', result.message)
    return c.json({ revision: result.revision, submission: result.submission })
  })

  return app
}
