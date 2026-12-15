# Git 提交与历史治理规范

> 适用于本仓库的提交信息、开发分支提交整理、主线合并与发布历史。

## 1. 提交信息规范（强制）

### 1.1 语言与 Conventional Commits

- 标题（Description）与正文（Body）必须使用简体中文，禁止英文、日文等非中文正文。
- 遵循 Conventional Commits；type 与 scope 使用英文小写。常用 type：`feat`、`fix`、`refactor`、`docs`、`chore`、`test`、`build`、`ci`、`perf`、`style`。
- 禁止在提交信息中添加任何 AI 签名、AI 尾注、作者署名或工具来源，例如 `Generated with ...`、`Co-Authored-By: ...`。

标题格式：

```
<type>(<scope>): <中文描述>
```

- `<scope>` 是可选的英文小写模块或能力域。本项目可用的 scope 例：`server`、`cli`、`app`、`admin`、`protocol`、`ui`、`api`、`store`、`docs`、`build`、`ci`。
- `<中文描述>` 简洁说明本次做了什么，必须使用简体中文，结尾不加句号。

正文格式：

- 标题与正文之间保留空行，正文使用简体中文，可用 `-` 列出要点。
- 正文说明“为什么改”和“改动要点”，不要逐行复述 diff。

正确示例：

```
feat(auth): 实现基于令牌的登录鉴权

- 统一令牌签发与校验，避免各接口重复处理鉴权
- 受保护接口由中间件校验令牌，失败时返回 401
```

错误示例：

```
feat(auth): add token-based login
```

### 1.2 禁止用阶段词代替改动内容

提交按功能点描述，不按开发阶段、时间批次或版本批次描述。最终提交的标题与正文禁止用 `Phase 0`、`P0`、`P1`、`P2`、`MVP`、`Sprint`、`第一期`、`本次迭代` 等词代替具体改动；这些词不能说明提交本身做了什么。

正确：

```
feat(auth): 实现令牌刷新接口
```

错误：

```
feat: 完成 MVP 第一期核心功能
```

## 2. 开发分支允许频繁提交

- `feature/*`、`fix/*`、`refactor/*` 等短生命周期开发分支应频繁、及时提交安全检查点，不得为了追求表面上的历史整洁而长期堆积大量未提交变更。
- 优先直接形成可保留的逻辑提交。开发分支上的提交无需刻意整理成干净历史：合入 `master` 时由 **Squash merge** 压成一条提交（见 §4.3）；`fixup!`、`squash!` 等临时标记可以留在开发分支。
- 临时 `WIP`、提交信息拼写修补和同一实现的跟随式修复不得未经整理直接或长期进入 `main` / `master`。
- 临时检查点可以尚未满足最终提交的完整粒度与验证门，但不得包含凭据、隐私数据等禁止内容，也不得推送或交给协作者继续开发；整理后的最终提交必须满足下文全部要求。

## 3. 最终逻辑提交的粒度与质量门（强制）

每个最终提交必须同时满足以下条件：

- **单一意图**：只完成一个功能点、一个修复、一次重构或一项文档治理；不把无关改动混在一起。
- **不混类型**：不得在同一提交中混合 `feat`、`fix`、`refactor` 等不同意图；顺手发现的问题另建对应类型的提交。
- **可独立理解**：仅查看该提交的说明与 diff，就能理解为什么改、改了什么。
- **可独立回滚**：撤销该提交不会被迫连带撤销无关能力。
- **可构建**：提交落地后代码能够编译或构建，不留下半截实现。
- **验证门通过**：最终提交前，本次影响范围内的格式化、静态检查、构建、单元测试、集成测试和必要的实机验收必须通过；具体判据见 `testing-and-quality.md`。验证门未全绿不得形成最终提交。

提交过大、包含多个意图或无法独立回滚时，必须按逻辑拆分。提交数量不是目标；提交边界以“一个可以独立理解和回滚的变更意图”为准，由行为、职责、依赖和回滚关系决定，不得按文件数量、开发时间、会话轮次、阶段编号或版本号机械划分。

一个中等规模需求可以由实现、测试、兼容性调整和耐久文档等多个逻辑提交组成；同一文件可以分属多个逻辑提交，多个文件也可以共同构成一个逻辑提交。

## 4. PR 工作流与合并策略（强制）

> 与 `.claude/rules/pr-workflow.md` 一致；细节以 pr-workflow.md 为准。

### 4.1 走 PR 与直推的边界

- **必须走 PR**：所有代码改动（feat / fix / refactor / test / build / ci 等）以及影响行为或契约的文档改动。
- **可以直接 push 到 `master`** 的仅限两类：
  - **简单的文档提交**（typo、措辞、说明补充等 docs 小改）；
  - **发布版本提交**（`chore(release): 发布 X.Y.Z`）。
- 除此之外一律走 PR，不得直接推 `master`。

### 4.2 一个 PR = 一个完整的功能或修复

- 每个 PR 只承担**一个完整的功能或修复**（单一意图），不把无关改动混进同一个 PR。
- PR 标题用 Conventional Commits（`<type>(<scope>): <中文描述>`，简体中文），正文写清改了什么、为什么（模板见 `.github/PULL_REQUEST_TEMPLATE.md`）。
- 开发分支（`feature/*`、`fix/*`、`refactor/*`）上可频繁提交安全检查点；`WIP`、`fixup!`、`squash!` 可以留在开发分支（合并时会被 squash 掉）。

### 4.3 合并方式：Squash merge（强制）

- PR 合入 `master` **一律用 Squash merge**，把 PR 的提交压成 `master` 上的一条提交。
- **Squash 后的 commit message 必须总结 PR 内容**：
  - 标题：`<type>(<scope>): <中文描述> (#<PR编号>)`（Conventional Commits，简体中文，结尾不加句号）；PR 编号放在**标题末尾**（GitHub 标准格式 `(#N)`，如 `(#29)`），这是 Squash merge 时的提交标题要求（PR 标题本身不带编号）；
  - 正文：用 `-` 列要点，说明为什么改与改动要点；
  - 不使用 GitHub 默认的 "Merge pull request #N …" 标题。
- GitHub 仓库设置只启用 squash merge（关闭 merge commit 与 rebase merge）。

### 4.4 发布提交与标签

- 版本由 `master` 上多个 PR 的 squash 提交组成。
- 发版时另建独立 release commit，并在该提交上创建独立 tag：

```
chore(release): 发布 X.Y.Z
vX.Y.Z
```

- release commit 只包含版本号、CHANGELOG 定稿以及发布所必需的元数据，不夹带功能、修复、重构或大范围格式化。
- 发布版本提交属于例外，**可以直接 push 到 `master`**。

### 4.5 已推送历史禁止重写

- 已 push 或已被协作者基于其继续开发的历史禁止重写；不得对这类提交执行 rebase、squash、amend 或 force push。
- 已发布版本发现问题时创建新的 `fix` 提交；需要撤销既有改动时优先使用 `git revert`，保留原提交与撤销原因。
- 只有尚未共享的本地开发分支可以整理提交；一旦共享，改用追加提交或 revert。
- 严禁对 `main` 或 `master` 执行 force push，包括 `git push --force` 与 `git push --force-with-lease`。

## 5. 文档入库边界（强制）

判据：活文档，也就是长期维护并作为真源的文档，应当入库；做完即弃的易朽过程稿留在 `.tmp/`。

应当入库的耐久文档：

- 产品与需求：`README.md`、`CHANGELOG.md`、`docs/PRD.md`。
- 架构与契约：`docs/ARCHITECTURE.md`、`docs/adr/*.md`、`docs/API.md`。
- 协作治理：`docs/CONTRIBUTING.md`、`.claude/rules/*.md`。

严禁入库的易朽过程稿：

- 实施计划、里程碑、路线图，例如 `实施计划.md`、`PLAN.md`、`roadmap.md`。
- 过程性报告，例如 `IMPLEMENTATION.md`、`执行报告.md`、`分析.md`、`audit-*.md`。
- AI 助手过程性笔记、交流稿、思路记录。

文档与代码的同步要求见 `docs/CONTRIBUTING.md` 与 `.claude/rules/doc-sync.md`。

## 6. 提交操作底线

- 禁止跳过或绕过 hooks，包括使用 `--no-verify`；hook 失败时必须修复原因后重新提交。
- 提交前确认未包含 `.env`、凭据、密钥、隐私数据或不应入库的大型二进制。
- 未经用户明确要求，不自动提交、不自动推送。

## 7. 禁止擅自开 PR 与破坏性操作（强制）

### 7.1 默认禁止创建 PR

- **默认禁止**执行 `gh pr create` / `gh pr create ...` / 任何创建 Pull Request 的 API 或等价操作。
- **仅当**用户在**当前对话**中明确说出「开 PR」「创建 PR」「提 PR」等授权时，才允许创建。
- 用户说「提交 / 推送 / 发版 / 修 CI / 撤回」**不等于**授权开 PR，不得借这些指令自行扩展到创建 PR。
- 合 `main` 若被分支保护挡住：向用户报告阻塞与可选方案，**等待指示**；不得自行开 PR「绕路」。
- 已误开的 PR：在用户要求关闭时立即 `gh pr close`，不再追加操作。

### 7.2 只读优先，破坏性操作必须经用户同意

- 代理对仓库与远端的**默认权限是只读**：查询、`status`、`diff`、`log`、`show`、`branch` 列举、`gh pr view` / `gh pr list` 等只读操作可自由执行。
- **任何破坏性或带外部副作用的操作**，必须先向用户说明将要执行什么、为什么、影响范围，并**获得当前对话内的明确同意**后才执行。包括但不限于：
  - `git push` / `git push --force*` / `git rebase` / `git reset --hard` / `git branch -D` / `git tag -d` / `git commit --amend` 已共享提交；
  - `gh pr create` / `gh pr merge` / `gh pr close` / `gh pr ready` / `gh issue create` / `gh issue close`；
  - 删除分支、删除标签、改写已 push 的历史；
  - 调用任何会触发 CI、通知、邮件、聊天推送、部署的命令。
- 「上一次同意过」**不构成**对后续同类操作的默示授权；每个新的破坏性动作都要单独确认。
- 拿不准是否属于破坏性时，**按破坏性处理**：先问，再做。

