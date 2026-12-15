# 功能规格：M6 CLI `aa`

> 状态：开发中　·　关联 PRD：FR-07、FR-12　·　分支：feature/m6-cli

## 1. 背景与目标

第一期 M6：把 `aa` CLI 做完整——登录、组织 / 仓库管理、集中式工作副本（clone / status / add / commit / update / revert）、历史与差异（log / diff）、文件锁，并支持 `bun build --compile` 打包为单文件可执行。

## 2. 需求（要什么）

- 配置：`~/.aa/config.json`（可用 `AA_HOME` 覆盖）保存服务器地址与令牌；`AA_SERVER` / `AA_TOKEN` 环境变量可覆盖。
- 登录：`aa login <email> <password> [--server <url>]`：登录 → 创建 CLI 令牌 → 保存配置。
- 组织 / 仓库：`aa org list|create`、`aa repo list|create`。
- 工作副本（`.aa/config.json` + `.aa/manifest.json`（base revision + path → { sha256, size }）+ `.aa/staged.json`）：
  - `aa clone <org>/<repo> [目录]`：拉最新修订树与对象，写清单。
  - `aa status`：对比清单（A / M / D）。
  - `aa add <路径...>`（`.` = 全部改动）。
  - `aa commit -m <说明> [--description]`：上传对象（PUT）→ 创建审批单（baseRevision = 清单修订号）。
  - `aa update`：拉最新修订；本地改动与最新修订冲突时拒绝；内容一致的本地改动只推进清单。
  - `aa revert [路径...]`：还原本地改动（重新下载清单里的对象 / 删除新增文件）。
  - `aa log [--limit N]`、`aa diff [from to]`（无参数看本地改动）。
  - `aa lock <path>` / `aa unlock <path>` / `aa locks`。
- 打包：`bun build --compile` 生成单文件 `apps/cli/dist/aa`（根脚本 `bun run build:cli`）。
- 范围外：CLI 审批命令（approve / reject 可在 Web 或 API 完成）、分支 / 推送（P2）、Electron。

## 3. 设计（怎么做）

- 目录：`context.ts` / `config.ts` / `http.ts` / `workcopy.ts` / `commands/{auth,org,repo,workcopy,lock}.ts` / `cli.ts` / `index.ts`。
- 测试可注入 `CliContext { cwd, env, stdout, stderr }`；e2e 用 `Bun.spawn` 起真实 server（独立 DB / 存储 / 端口）。

## 4. 任务拆分

- [x] 配置 / HTTP 客户端 / 工作副本库（清单、状态、sha256、路径校验）
- [x] 命令：login / org / repo / clone / status / add / commit / log / diff / update / revert / lock
- [x] `bun build --compile` 脚本与验证
- [x] 测试：cli 基础 4 条 + e2e 1 条（46 断言）
- [x] 文档同步：PRD / CHANGELOG

## 5. 验收标准

- `aa login` 保存令牌；后续命令用 Bearer 鉴权。
- clone 空仓库 r0；add / commit 创建审批单；审批合并后 update 到 r1；log / diff 正确；第二轮到 r2。
- revert 单路径 / 全部；status 正确显示 A / M / D；update 冲突时拒绝。
- lock / locks / unlock 可用。
- `bun build --compile` 生成的 `aa` 可执行 `--version` / `--help`。
- 全量 `bun test` / `bun run typecheck` / `bun run lint` / `bun run format:check` 全绿。

## 6. 风险 / 待定

- `status` 会哈希清单里的全部文件（大资产时较慢），后续可加 size / mtime 快路径。
- `aa commit` 后本地清单仍为旧修订（审批合并后 `aa update` 推进），符合集中式模型。
- 审批 / 拒绝需在 Web 或 API 完成（CLI 暂未带 approve / reject 命令）。
