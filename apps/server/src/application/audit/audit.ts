import type { AppDb } from '../../infrastructure/db/client'
import { auditLogs } from '../../infrastructure/db/schema'
import { newId } from '../../infrastructure/ids'

export interface AuditInput {
  orgId?: string | null
  /** 操作者（用户 id / 管理员 id） */
  actor: string
  /** 动作标识，如 auth.login / submission.create / submission.review */
  action: string
  /** 操作对象（如审批单 id、路径、成员 id） */
  target?: string | null
  result?: 'success' | 'failure'
  /** 仅允许服务端生成的操作摘要，不记录原始请求。 */
  detail?: string
}

/** 记录一条审计日志（关键操作：登录、提交、审批、权限变更、锁等） */
export function recordAudit(db: AppDb, input: AuditInput): void {
  db.insert(auditLogs)
    .values({
      id: newId(),
      orgId: input.orgId ?? null,
      actor: input.actor,
      action: input.action,
      target: input.target ?? null,
      result: input.result ?? 'success',
      detail: input.detail ?? null,
      createdAt: new Date().toISOString(),
    })
    .run()
}
