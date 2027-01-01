import { and, desc, eq, sql } from 'drizzle-orm'
import type { SubmissionStatus } from '@allin-assets/protocol'
import { isValidRepoPath } from '../../domain/repo/path'
import { canTransition, statusAfterReview } from '../../domain/submission/state'
import type { AppDb } from '../../infrastructure/db/client'
import {
  reviews,
  repos,
  revisions,
  submissionChanges,
  submissions,
  treeEntries,
} from '../../infrastructure/db/schema'
import { newId } from '../../infrastructure/ids'
import { recordAudit } from '../audit/audit'
import { findLocksHeldByOthers } from '../lock/lock'
import { getObjectRecord } from '../object/object'
import type { RepoRow } from '../repo/repo'
import { getRevisionByNumber, getTreeEntries } from '../repo/revision'
import type { RevisionRow } from '../repo/revision'

export type SubmissionRow = typeof submissions.$inferSelect
export type SubmissionChangeRow = typeof submissionChanges.$inferSelect
export type ReviewRow = typeof reviews.$inferSelect

/** 评审记录对外响应形状 */
export function toReviewInfo(row: ReviewRow) {
  return {
    id: row.id,
    submissionId: row.submissionId,
    reviewerId: row.reviewerId,
    verdict: row.verdict as 'approve' | 'reject',
    comment: row.comment ?? undefined,
    createdAt: row.createdAt,
  }
}

/** 审批单对外响应形状 */
export function toSubmissionInfo(row: SubmissionRow) {
  return {
    id: row.id,
    repoId: row.repoId,
    authorId: row.authorId,
    title: row.title,
    description: row.description ?? undefined,
    status: row.status as SubmissionStatus,
    baseRevision: row.baseRevision,
    createdAt: row.createdAt,
  }
}

/** 审批单里的一条变更（对外响应形状） */
export function toChangeInfo(row: SubmissionChangeRow) {
  return {
    path: row.path,
    action: row.action as 'add' | 'modify' | 'delete',
    sha256: row.sha256 ?? undefined,
  }
}

export interface CreateSubmissionInput {
  repo: RepoRow
  authorId: string
  title: string
  description?: string
  baseRevision: number
  changes: { path: string; action: 'add' | 'modify' | 'delete'; sha256?: string }[]
}

export type CreateSubmissionResult =
  | { status: 'created'; submission: ReturnType<typeof toSubmissionInfo> }
  | { status: 'validation'; message: string }
  | { status: 'conflict'; message: string }

/** 创建审批单（提交）：校验基线、路径与对象，写入 in_review 状态 */
export function createSubmission(db: AppDb, input: CreateSubmissionInput): CreateSubmissionResult {
  return db.transaction(() => createSubmissionInTransaction(db, input), { behavior: 'immediate' })
}

function createSubmissionInTransaction(
  db: AppDb,
  input: CreateSubmissionInput,
): CreateSubmissionResult {
  const { repo } = input
  const latest = repo.nextRevision - 1
  if (input.baseRevision > latest)
    return { status: 'conflict', message: 'baseRevision 超过最新修订' }

  // 基线树（baseRevision = 0 视为空树）
  const baseTree = new Set<string>()
  if (input.baseRevision > 0) {
    const base = getRevisionByNumber(db, repo.id, input.baseRevision)
    if (!base) return { status: 'conflict', message: '基线修订不存在' }
    for (const entry of getTreeEntries(db, base.id)) baseTree.add(entry.path)
  }

  const seen = new Set<string>()
  for (const change of input.changes) {
    if (!isValidRepoPath(change.path)) {
      return { status: 'validation', message: `非法路径：${change.path}` }
    }
    if (seen.has(change.path)) {
      return { status: 'validation', message: `重复路径：${change.path}` }
    }
    seen.add(change.path)

    if (change.action === 'delete') {
      if (!baseTree.has(change.path)) {
        return { status: 'conflict', message: `路径不存在：${change.path}` }
      }
      continue
    }

    if (!change.sha256) return { status: 'validation', message: `缺少 sha256：${change.path}` }
    if (!getObjectRecord(db, repo.orgId, change.sha256)) {
      return { status: 'validation', message: `对象不存在：${change.sha256}` }
    }
    if (change.action === 'add') {
      if (baseTree.has(change.path))
        return { status: 'conflict', message: `路径已存在：${change.path}` }
    } else if (!baseTree.has(change.path)) {
      return { status: 'conflict', message: `路径不存在：${change.path}` }
    }
  }

  // 文件锁：路径被他人持锁时禁止提交
  const locked = findLocksHeldByOthers(
    db,
    repo.id,
    input.changes.map((change) => change.path),
    input.authorId,
  )
  if (locked.length > 0) {
    return {
      status: 'conflict',
      message: `路径已被锁定：${locked.map((lock) => lock.path).join(', ')}`,
    }
  }

  const id = newId()
  const createdAt = new Date().toISOString()
  const row: SubmissionRow = {
    id,
    repoId: repo.id,
    authorId: input.authorId,
    title: input.title,
    description: input.description ?? null,
    status: 'in_review',
    baseRevision: input.baseRevision,
    createdAt,
  }
  db.insert(submissions).values(row).run()
  for (const change of input.changes) {
    db.insert(submissionChanges)
      .values({
        submissionId: id,
        path: change.path,
        action: change.action,
        sha256: change.action === 'delete' ? null : (change.sha256 ?? null),
      })
      .run()
  }

  recordAudit(db, {
    orgId: repo.orgId,
    actor: input.authorId,
    action: 'submission.create',
    target: id,
  })
  return { status: 'created', submission: toSubmissionInfo(row) }
}

/** 评审（approve / reject）：仅 in_review 状态可评审，写入 reviews 并迁移状态 */
export type CreateReviewResult =
  | {
      status: 'ok'
      review: ReturnType<typeof toReviewInfo>
      submission: ReturnType<typeof toSubmissionInfo>
    }
  | { status: 'not-found' }
  | { status: 'conflict'; message: string }

export function createReview(
  db: AppDb,
  repo: RepoRow,
  input: {
    submissionId: string
    reviewerId: string
    verdict: 'approve' | 'reject'
    comment?: string
  },
): CreateReviewResult {
  return db.transaction(() => createReviewInTransaction(db, repo, input), { behavior: 'immediate' })
}

function createReviewInTransaction(
  db: AppDb,
  repo: RepoRow,
  input: {
    submissionId: string
    reviewerId: string
    verdict: 'approve' | 'reject'
    comment?: string
  },
): CreateReviewResult {
  const submission = db
    .select()
    .from(submissions)
    .where(and(eq(submissions.id, input.submissionId), eq(submissions.repoId, repo.id)))
    .get()
  if (!submission) return { status: 'not-found' }

  const current = submission.status as SubmissionStatus
  const next = statusAfterReview(input.verdict)
  if (!canTransition(current, next)) {
    return { status: 'conflict', message: `审批单状态为 ${submission.status}，不能评审` }
  }

  const review: ReviewRow = {
    id: newId(),
    submissionId: submission.id,
    reviewerId: input.reviewerId,
    verdict: input.verdict,
    comment: input.comment ?? null,
    createdAt: new Date().toISOString(),
  }
  db.insert(reviews).values(review).run()
  db.update(submissions).set({ status: next }).where(eq(submissions.id, submission.id)).run()
  recordAudit(db, {
    orgId: repo.orgId,
    actor: input.reviewerId,
    action: next === 'approved' ? 'submission.approve' : 'submission.reject',
    target: submission.id,
  })

  return {
    status: 'ok',
    review: toReviewInfo(review),
    submission: toSubmissionInfo({ ...submission, status: next }),
  }
}

/** 审批单列表（可按状态过滤，按创建时间倒序） */
export function listSubmissions(db: AppDb, repoId: string, status?: SubmissionStatus) {
  const rows = status
    ? db
        .select()
        .from(submissions)
        .where(and(eq(submissions.repoId, repoId), eq(submissions.status, status)))
        .orderBy(desc(submissions.createdAt), desc(submissions.id))
        .all()
    : db
        .select()
        .from(submissions)
        .where(eq(submissions.repoId, repoId))
        .orderBy(desc(submissions.createdAt), desc(submissions.id))
        .all()
  return rows.map(toSubmissionInfo)
}

/** 审批单详情（含变更列表）；不存在返回 null */
export function getSubmissionDetail(db: AppDb, repoId: string, submissionId: string) {
  const row = db
    .select()
    .from(submissions)
    .where(and(eq(submissions.id, submissionId), eq(submissions.repoId, repoId)))
    .get()
  if (!row) return null
  const changes = db
    .select()
    .from(submissionChanges)
    .where(eq(submissionChanges.submissionId, row.id))
    .orderBy(submissionChanges.path)
    .all()
  const reviewRows = db
    .select()
    .from(reviews)
    .where(eq(reviews.submissionId, row.id))
    .orderBy(reviews.createdAt, reviews.id)
    .all()
  return {
    submission: toSubmissionInfo(row),
    changes: changes.map(toChangeInfo),
    reviews: reviewRows.map(toReviewInfo),
  }
}

export type MergeSubmissionResult =
  | { status: 'ok'; revision: RevisionRow; submission: ReturnType<typeof toSubmissionInfo> }
  | { status: 'not-found' }
  | { status: 'conflict'; message: string }

/**
 * 合并审批单：仅已通过（approved）且基线 = 当前最新修订时可合入。
 * 同步执行：重新读取仓库最新状态 → 应用变更 → 修订号原子自增 → 写修订与树 → 标记 merged。
 */
export function mergeSubmission(
  db: AppDb,
  repo: RepoRow,
  submissionId: string,
  actorId: string,
): MergeSubmissionResult {
  return db.transaction(() => mergeSubmissionInTransaction(db, repo, submissionId, actorId), {
    behavior: 'immediate',
  })
}

function mergeSubmissionInTransaction(
  db: AppDb,
  repo: RepoRow,
  submissionId: string,
  actorId: string,
): MergeSubmissionResult {
  const current = db.select().from(repos).where(eq(repos.id, repo.id)).get()
  if (!current) return { status: 'not-found' }

  const submission = db
    .select()
    .from(submissions)
    .where(and(eq(submissions.id, submissionId), eq(submissions.repoId, repo.id)))
    .get()
  if (!submission) return { status: 'not-found' }
  if (!canTransition(submission.status as SubmissionStatus, 'merged')) {
    return { status: 'conflict', message: '只有已通过的审批单才能合入' }
  }

  const head = current.nextRevision - 1
  if (submission.baseRevision !== head) {
    return { status: 'conflict', message: '基线修订已过期，请基于最新修订重新提交' }
  }

  // 基线树
  const tree = new Map<string, { sha256: string; size: number }>()
  if (submission.baseRevision > 0) {
    const baseRev = getRevisionByNumber(db, repo.id, submission.baseRevision)
    if (!baseRev) return { status: 'conflict', message: '基线修订不存在' }
    for (const entry of getTreeEntries(db, baseRev.id)) {
      tree.set(entry.path, { sha256: entry.sha256, size: entry.size })
    }
  }

  const changes = db
    .select()
    .from(submissionChanges)
    .where(eq(submissionChanges.submissionId, submission.id))
    .all()

  // 文件锁：路径被他人持锁时不能合入
  const locked = findLocksHeldByOthers(
    db,
    repo.id,
    changes.map((change) => change.path),
    submission.authorId,
  )
  if (locked.length > 0) {
    return {
      status: 'conflict',
      message: `路径已被锁定：${locked.map((lock) => lock.path).join(', ')}`,
    }
  }

  for (const change of changes) {
    if (change.action === 'delete') {
      if (!tree.has(change.path))
        return { status: 'conflict', message: `路径不存在：${change.path}` }
      tree.delete(change.path)
      continue
    }
    if (!change.sha256) return { status: 'conflict', message: `缺少 sha256：${change.path}` }
    const obj = getObjectRecord(db, repo.orgId, change.sha256)
    if (!obj) return { status: 'conflict', message: `对象不存在：${change.path}` }
    if (change.action === 'add' && tree.has(change.path)) {
      return { status: 'conflict', message: `路径已存在：${change.path}` }
    }
    if (change.action === 'modify' && !tree.has(change.path)) {
      return { status: 'conflict', message: `路径不存在：${change.path}` }
    }
    tree.set(change.path, { sha256: change.sha256, size: obj.size })
  }

  // 修订号原子自增
  const updated = db
    .update(repos)
    .set({ nextRevision: sql`${repos.nextRevision} + 1` })
    .where(eq(repos.id, repo.id))
    .returning({ nextRevision: repos.nextRevision })
    .get()
  if (!updated) return { status: 'conflict', message: '仓库不存在' }

  const number = updated.nextRevision - 1
  const revisionId = newId()
  const createdAt = new Date().toISOString()
  const message = submission.title
  db.insert(revisions)
    .values({
      id: revisionId,
      repoId: repo.id,
      number,
      message,
      authorId: submission.authorId,
      createdAt,
    })
    .run()

  const sorted = [...tree.entries()].sort(([a], [b]) => a.localeCompare(b))
  for (const [path, entry] of sorted) {
    db.insert(treeEntries)
      .values({ revisionId, path, kind: 'file', sha256: entry.sha256, size: entry.size })
      .run()
  }

  db.update(submissions).set({ status: 'merged' }).where(eq(submissions.id, submission.id)).run()
  recordAudit(db, {
    orgId: repo.orgId,
    actor: actorId,
    action: 'submission.merge',
    target: submission.id,
  })

  const revision: RevisionRow = {
    id: revisionId,
    repoId: repo.id,
    number,
    message,
    authorId: submission.authorId,
    createdAt,
  }
  return {
    status: 'ok',
    revision,
    submission: toSubmissionInfo({ ...submission, status: 'merged' }),
  }
}
