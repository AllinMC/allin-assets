# 功能规格：M4 提交与修订

> 状态：开发中　·　关联 PRD：FR-08、FR-09　·　分支：feature/m4-submission-revision

## 1. 背景与目标

第一期 M4：把「提交 → 审批单（submission）→ 合入主线生成修订（revision）」的后端主干落下来，并提供修订历史（log）、单修订查询（show）与两修订差异（diff）。审批（approve / reject）操作在 M5 落地；本里程碑只实现 `submission` 的创建 / 查询 / 合并与修订历史 / 差异。

## 2. 需求（要什么）

- 审批单：
  - `POST /api/v1/orgs/{org}/repos/{repo}/submissions`：`{ title, description?, baseRevision, changes: [{ path, action: "add"|"modify"|"delete", sha256? }] }`，需要 `repo.write`；创建后状态为 `in_review`。
  - 校验：路径合法（非空、不以 `/` 开头 / 结尾、无空段 / `.` / `..` / 反斜杠）、路径不重复、add / modify 必须带已上传到本组织的对象、add 的路径在基线树中不存在、modify / delete 的路径在基线树中存在；`baseRevision` 不得超过最新修订。
  - `GET .../submissions?status=` 列表、`GET .../submissions/{id}` 详情（含变更列表）。
  - `POST .../submissions/{id}/merge`：只有 `approved` 且 `baseRevision === 最新修订` 时可合入；需要 `submission.review`；事务性生成自增修订号（r1、r2、…）、复制基线树并应用 add / modify / delete、把审批单标为 `merged`；否则 409 `CONFLICT`。
- 修订：
  - `GET .../commits?limit=`：修订历史（按修订号倒序，默认 50、最大 200）。
  - `GET .../commits/{rev}`：单个修订。
  - `GET .../diff?from=&to=`：两个修订的差异（from 缺省 = to - 1，to 缺省 = 最新；修订 0 视为空树）→ `{ from, to, entries: [{ path, action, before, after }] }`。
- 并发：同一基线的两个审批单并发合并只能成功一份，修订号不得重复（`repos.next_revision` 原子自增，SQLite 单线程串行）。
- 范围外：review approve / reject（M5）、锁与审计（M5）、分支 / 合并（P2）、CLI 与 Web（M6 / M7）。

## 3. 设计（怎么做）

- protocol：`submission.ts` 补 `submissionWithChangesSchema`、`mergeSubmissionResponseSchema`，`baseRevision` 改为非负；`repo/revision.ts` 补 `logQuerySchema`、`diffQuerySchema`、`diffEntrySchema`、`diffResponseSchema`。
- 领域：`domain/repo/path.ts`（`isValidRepoPath`）。
- 应用：`application/repo/revision.ts`（`listRevisions` / `getRevisionByNumber` / `getTreeEntries`）、`application/repo/diff.ts`（`diffRevisions`）、`application/submission/submission.ts`（`createSubmission` / `listSubmissions` / `getSubmissionDetail` / `mergeSubmission`）。
- 接口：`interfaces/http/routes/revisions.ts`（commits / diff）、`interfaces/http/routes/submissions.ts`（创建 / 列表 / 详情 / 合并），挂在 `/api/v1/orgs`。
- 合并：重新读取仓库最新 `next_revision` 校验基线 → 应用变更（校验对象存在）→ `UPDATE ... SET next_revision = next_revision + 1 RETURNING` 取修订号 → 写 `revisions` 与 `tree_entries` → 更新审批单为 `merged`。全程同步，单线程下即原子。

## 4. 任务拆分

- [x] protocol 契约：审批单详情 / 合并响应 / log、diff 查询与响应
- [x] 路径校验领域函数
- [x] 修订历史 / 单修订 / 差异应用层
- [x] 审批单创建（含校验）/ 列表 / 详情 / 合并
- [x] 路由挂载
- [x] 测试：r1 / r2 全流程、校验与冲突、权限、并发修订号
- [x] 文档同步：PRD、API、CHANGELOG

## 5. 验收标准

- 两次提交（base 0 → r1，base 1 → r2）生成 `number` 1、2；`tree` 反映 add / modify / delete 结果。
- 未通过（`in_review`）的审批单合并 → 409；`approved` 后合并成功并变为 `merged`；重复合并 → 409。
- 过期基线（合并时 `baseRevision` ≠ 最新修订）→ 409。
- 非法路径 / 重复路径 / 缺 sha256 / 对象不存在 → 422；add 已存在路径、modify / delete 不存在路径 → 409。
- 权限：artist 可提交、合并 → 403；非成员 404；未登录 401。
- 并发合并同一基线的两个审批单：恰有一份成功（200 / 409），修订号不重复。
- `commits` 倒序与 `limit`；`commits/{rev}` 404 / 422；`diff` 默认相邻修订、显式 from/to 正确、越界 404。
- `bun test` / `bun run typecheck` / `bun run lint` / `bun run format:check` 全绿。

## 6. 风险 / 待定

- 审批（approve / reject）在 M5，当前 `merge` 只接受 `approved`；M4 测试通过直接改库模拟通过状态。
- `merge` 目前只校验对象存在，未做文件锁检查（M5 落锁后补上）。
- `diff` 以修订号为输入；后续如需按路径过滤 / 统计，再扩展。
