# PR 工作流规则（防流程漂移）

> 本项目的协作与合并流程。与 `git-commit.md` 互补；两者冲突时以本文件为准。

## 1. 全部走 PR（两个例外）

- **必须走 PR**：所有代码改动（feat / fix / refactor / test / build / ci 等）以及影响行为或契约的文档改动。
- **可以直接 push 到 `master`** 的仅限两类：
  - **简单的文档提交**（typo、措辞、说明补充等 docs 小改）；
  - **发布版本提交**（`chore(release): 发布 X.Y.Z`）。
- 除此之外一律走 PR，不得直接推 `master`。

## 2. 一个 PR = 一个完整的功能或修复

- 每个 PR 只承担**一个完整的功能或修复**（单一意图），不把无关改动混进同一个 PR。
- PR 标题用 Conventional Commits（`<type>(<scope>): <中文描述>`，简体中文，结尾不加句号），正文写清改了什么、为什么（模板见 `.github/PULL_REQUEST_TEMPLATE.md`）。
- 开发分支（`feature/*`、`fix/*`、`refactor/*`）上可频繁提交安全检查点；`WIP`、`fixup!`、`squash!` 可以留在开发分支（合并时会被 squash 掉）。

## 3. 合并方式：Squash merge（强制）

- PR 合入 `master` **一律用 Squash merge**，把 PR 的提交压成 `master` 上的一条提交。
- **Squash 后的 commit message 必须总结 PR 内容**：
  - 标题：`<type>(<scope>): <中文描述> (#<PR编号>)`（Conventional Commits，简体中文，结尾不加句号）；
  - **PR 编号放在标题末尾**（GitHub 标准格式 `(#N)`，如 `feat: 实现账号体系（M2） (#29)`）：这是 **Squash merge 时的提交标题**要求，不是创建 PR 时的标题（PR 标题本身不带编号）。用 `gh pr merge --squash` 或自填标题时要手动补上 ` (#N)`（不自填时 GitHub 默认标题会自动带）；
  - 正文：用 `-` 列要点，说明为什么改与改动要点；
  - 不使用 GitHub 默认的 "Merge pull request #N …" 标题。
- GitHub 仓库设置：只启用 squash merge（关闭 merge commit 与 rebase merge）。

## 4. 发布版本

- 版本由 `master` 上多个 PR 的 squash 提交组成。
- 发版另建独立 release commit（`chore(release): 发布 X.Y.Z`）并打 `vX.Y.Z` tag；该 commit 可直接 push。
- release commit 只包含版本号、CHANGELOG 定稿与发布所必需的元数据。

## 5. 已推送历史禁止重写

- 已 push 或已被协作者依赖的历史不得 rebase / amend / force push。
- 撤销既有改动用 `git revert`；只有尚未共享的本地开发分支可以整理提交。
- 严禁对 `master` 执行 force push（含 `--force-with-lease`）。

## 红线（出现即停止并先确认）

绕过 PR 直接推 `master`（除「简单文档」「发布版本」两个例外）· 一个 PR 塞多个意图 · 用 merge commit / rebase merge 合 PR · squash 提交信息不总结 PR 内容 · squash 提交标题末尾漏掉 PR 编号 · 对 `master` 做 force push。
