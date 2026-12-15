# 功能规格：M5 审批流 / 文件锁 / 审计日志

> 状态：开发中　·　关联 PRD：FR-10、FR-15、FR-16　·　分支：feature/m5-review-lock-audit

## 1. 背景与目标

第一期 M5：补齐审批动作（approve / reject）与状态机、路径级文件锁（独占 / 续期 / 过期回收 / `lock.force`）与关键操作审计日志；并把文件锁接入提交与合并校验。

## 2. 需求（要什么）

- 评审：`POST /api/v1/orgs/{org}/repos/{repo}/submissions/{id}/reviews`，`{ verdict: "approve"|"reject", comment? }`，需要 `submission.review`；仅 `in_review` 可评审（approve → `approved`；reject → `rejected`），其余状态 409 `CONFLICT`；写 `reviews` 记录；审批单详情返回 `reviews`。
- 被拒绝后可修改并**新建审批单**重新提交（新审批单 `baseRevision` 仍须 ≤ 最新修订）。
- 文件锁：
  - `GET .../locks`：当前有效（未过期）的锁；`POST .../locks` `{ path }`：加锁（需要 `repo.write`；默认 24h；他人持有效锁 → 409；自己持有 → 续期 200；过期锁自动清理）；`DELETE .../locks/{id}`：解锁（持锁人或拥有 `lock.force` 权限 → 200，否则 403）。
  - 路径校验同仓库路径规则（非法 422）。
  - 提交 / 合并：变更路径若被**他人**持有效锁 → 409 `CONFLICT`；作者本人持锁不受影响；过期锁不阻塞。
- 审计日志：`audit_logs` 记录关键操作：`auth.login`、`member.add` / `member.role` / `member.remove`、`submission.create` / `submission.approve` / `submission.reject` / `submission.merge`、`lock.create` / `lock.delete`（字段：orgId、actor、action、target、createdAt）。
- 范围外：管理端审计查看接口（M8）、锁的后台定时清理（读时过滤 + 写时清理）、其余审计事件。

## 3. 设计（怎么做）

- 领域：`domain/submission/state.ts`（状态机 `TRANSITIONS` / `canTransition` / `statusAfterReview`）。
- 应用：`application/audit/audit.ts`（`recordAudit`）；`application/lock/lock.ts`（`listActiveLocks` / `getActiveLock` / `findLocksHeldByOthers` / `acquireLock` / `releaseLock`）；`application/submission/submission.ts` 增 `createReview`、锁检查、审计埋点、详情 `reviews`。
- 接口：`interfaces/http/routes/locks.ts`；`routes/submissions.ts` 增 review 路由；`routes/auth.ts` 登录审计；`routes/orgs.ts` 成员变更审计。
- protocol：`reviewSchema`、`createLockResponseSchema`。

## 4. 任务拆分

- [x] protocol 契约（review / lock）
- [x] 状态机领域函数
- [x] 评审接口与详情 reviews
- [x] 文件锁应用层与路由（加锁 / 列表 / 解锁 / 过期回收 / 强制解锁）
- [x] 提交与合并的锁阻塞
- [x] 审计日志埋点
- [x] 测试：review / locks / audit
- [x] 文档同步：PRD / API / CHANGELOG

## 5. 验收标准

- approve → approved → merge 成功；已评审再评审 / 已合并再评审 → 409。
- reject → rejected；rejected 不能 merge（409）、不能再次 review（409）；作者可新建审批单再提交并合并。
- artist 评审 → 403；非法 verdict → 422；不存在审批单 404；未登录 401；非成员 404。
- 加锁 201、自己续期 200 且同一 id、他人冲突 409、列表、持锁人解锁 200、非持锁人 403、`lock.force` 强制解锁 200、过期锁可被他人重新加锁且不阻塞提交、非法路径 422、不存在锁 404。
- 他人持锁 → 提交 409 / 合并 409；本人持锁正常。
- 审计日志记录登录、成员变更、提交、评审、合并、锁操作。
- `bun test` / `bun run typecheck` / `bun run lint` / `bun run format:check` 全绿。

## 6. 风险 / 待定

- 锁默认 24h 固定；过期行在读时过滤、同路径再次加锁时清理。
- 被拒绝后重新提交采用「新建审批单」方式（无 draft / 编辑接口）。
- 管理端审计查看接口在 M8。
