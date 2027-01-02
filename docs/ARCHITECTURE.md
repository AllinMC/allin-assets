# 架构设计：AllinAssets

> 系统当前真貌（HOW）。始终原地更新到现状；结构 / 机制变了就改它。

## 1. 定位与边界

AllinAssets 是一个**集中式、多租户的游戏资产管理平台**：服务端是唯一真源，客户端（用户端 Web、CLI、管理端，以及后续的 Electron 壳）通过 HTTPS API 读写。

- 管的是：贴图 / 图片、模型（`.bbmodel` 等）、字体、音效等二进制资产。
- 不管：代码托管（仍在 GitHub / GitLab）、通用 Git 仓库服务、实时协同编辑。

与外部系统的边界：对象存储后端（本地磁盘 / S3 兼容 / 后续第三方云盘）只负责字节存储。

## 2. 模块与依赖

```
apps/server     Bun + Hono：HTTP API + 静态资源（用户端 SPA，管理端界面规划在 M8）
apps/app        用户端 SPA（React + Vite + Tailwind v4 + shadcn/ui + Magic UI）
apps/admin      管理端 SPA（独立用户体系）
apps/cli        CLI `aa`（TypeScript，bun build --compile 单文件）
apps/desktop    Electron 壳（P2，加载 apps/app 的 SPA）
packages/protocol    zod 契约（请求 / 响应 / 枚举），前后端共享
packages/api-client  类型化 API 客户端（基于 protocol）
packages/ui          shadcn/ui 组件 + Magic UI 动效组件 + Tailwind 主题（用户端与管理端共用）
```

依赖方向：`apps/* → packages/*`，单向，`packages/*` 不依赖 `apps/*`；`apps/app` 与 `apps/admin` 互不依赖。

### 2.1 工程结构与包名

[Blockbench 插件](../integrations/blockbench/README.md) 在 `integrations/blockbench` 独立构建，复用 `packages/api-client` 的请求、暂存传输和协议类型。客户端通过受控的 HTTPS 模块连接服务，登录状态仅存在内存中，浏览器的本地缓存逻辑不进入插件。每个打开的工程绑定账号、仓库、修改列表和原路径，同一草稿版本下的编辑串行发送。退出或卸载后释放监听器并使迟到的回执失效。

```
AllinAssets/
├── apps/
│   ├── server/          # Bun + Hono 服务端
│   │   └── src/         # 分层：domain / application / infrastructure / interfaces
│   │       ├── index.ts       # 组合根：建 DB → 迁移 → 引导 → 启动
│   │       ├── domain/        # 领域层：纯业务规则（无 IO、无框架）
│   │       ├── application/   # 应用层：用例 / 数据访问（按上下文分目录）
│   │       ├── infrastructure/# 基础设施：db / crypto / ids
│   │       └── interfaces/http/# 接口层：app、*context、http-error、routes/
│   ├── app/             # 用户端 SPA（React + Vite + Tailwind v4 + shadcn/ui + Magic UI）
│   │   └── src/         # pages / components（ide 外壳与搜索、repo 工作台：资源管理器 × 版本管理）/ lib（业务：format / permissions 等）
│   ├── admin/           # 管理端 SPA（独立用户体系）
│   ├── cli/             # CLI `aa`（TypeScript → bun build --compile）
│   └── desktop/         # Electron 壳（P2）
├── packages/
│   ├── protocol/        # zod 契约：按上下文分目录（common/auth/admin/org/repo/submission/object/lock）
│   ├── api-client/      # 类型化 API 客户端（api / 类型 / objectUrl / sha256Hex）
│   └── ui/              # shadcn/ui + Magic UI 组件 + IDE 外壳通用组件（src/components/ide）+ Tailwind 主题（src/styles.css）
└── docs/                # PRD / ARCHITECTURE / API / OPERATIONS / ADR / specs
```

服务端分层与分包规则见 [`.claude/rules/package-structure.md`](../.claude/rules/package-structure.md)。

包名：`@allin-assets/protocol`、`@allin-assets/api-client`、`@allin-assets/ui`；包管理器统一用 bun workspaces。

工具链：**TypeScript 6.0.3**（`bun run typecheck` → `tsc --noEmit`）。注：TS 7（Go 原生编译器）当前不带 API、typescript-eslint 尚不支持，等生态跟上后再升级。

> 上述目录已于 M1 建立工程骨架（bun workspace / packages/protocol / apps/server / 四端空壳）。

## 3. 数据模型

| 表 | 关键字段 | 说明 |
|---|---|---|
| `orgs` | id, slug, name, quota_object_size, quota_storage | 租户（配额 `NULL` = 不限） |
| `settings` | key, value | 平台配置：公开注册开关、默认组织配额 |
| `users` | id, email, display_name, password_hash | 用户端账号 |
| `org_members` | org_id, user_id, role | 账号在组织内的角色 |
| `repos` | id, org_id, slug, name | 资产仓库 |
| `revisions` | id, repo_id, number, message, author_id, created_at | 修订（每仓库自增 number） |
| `tree_entries` | revision_id, path, kind, sha256, size | 某修订下的路径树 |
| `objects` | org_id, sha256, size, storage, created_at | 内容寻址对象（按组织隔离，`(org_id, sha256)` 主键） |
| `submissions` | id, repo_id, author_id, title, description, status, base_revision | 审批单 |
| `submission_changes` | submission_id, path, action, sha256 | 审批单的变更列表 |
| `reviews` | submission_id, reviewer_id, verdict, comment | 评审记录 |
| `locks` | repo_id, path, holder_id, expires_at | 文件锁 |
| `tokens` | id, user_id, token_hash, expires_at | CLI 令牌 |
| `sessions` | id, user_id, expires_at | 用户端 Web 会话 |
| `admin_users` / `admin_sessions` | ... | **管理端独立用户体系** |
| `audit_logs` | id, org_id, actor, action, target, created_at | 审计日志 |

所有业务表带 `org_id`（租户隔离列）；对象存储按 org 前缀隔离。主键使用 ULID 字符串（可排序、不暴露自增）；`orgs.slug` 唯一（`^[a-z0-9][a-z0-9-]{1,31}$`）。

## 4. 接口

见 [`docs/API.md`](API.md)。概览：`/api/v1/auth/*`（用户端认证）、`/api/v1/orgs/{org}/...`（租户资源）、`/api/v1/admin/*`（管理端，独立会话）。

## 5. 关键机制

### 5.1 请求管道

```
请求 → Hono 路由
  → 认证：用户端会话 Cookie（allin_session） / CLI Bearer 令牌 / 管理端独立会话（admin_session）
  → 解析 org（路径参数 {org}）→ 成员校验 → 角色 → 权限点判定
  → zod 校验（请求体 / 查询参数）
  → handler（写操作在事务内）
  → 审计日志
```

### 5.2 集中式工作副本

- `aa clone` / `aa checkout`：把某修订的树拉到本地，并写 `.aa/` 元数据：
  - `.aa/config.json`：repo、org、remote
  - `.aa/manifest.json`：base revision + `path → { sha256, size }`
- `aa status`：本地文件与基线对比（新增 / 修改 / 删除）。
- `aa add` / `aa commit`：上传差异对象，创建审批单（submission）。
- `aa update`：拉最新修订；本地有未提交改动且会冲突时**拒绝**而不是覆盖。
- 客户端**不保存历史**。

### 5.3 内容寻址与对象传输

- 对象标识 = 内容 `sha256`；按**组织隔离**（`objects` 以 `(org_id, sha256)` 为主键，同一内容在不同组织各存一份）；上传流式校验，写入后不可变；同组织内同内容自动去重。
- 对象存储布局：`{STORAGE_ROOT}/orgs/{orgId}/objects/{ab}/{cd}/{sha256}`（本地驱动；S3 驱动同构键）。
- 传输协议类似 LFS 的 batch：`POST objects/batch` 换上传 / 下载地址 → `PUT` / `GET`（支持 `Range`）。

### 5.4 修订与提交

- 每次 merge 在仓库内生成自增 `number`（r1, r2, …）；树与对象引用在事务内原子生效。
- 并发提交时修订号不得重复。
- `log` / `show` / `diff` 读服务端修订数据。

### 5.5 审批状态机

`draft → in_review → approved → merged`；`rejected` 回到作者，可修改后再提。
只有 `approved` 才能 `merge` 为正式修订；非法迁移必须拒绝。

### 5.6 多租户与权限

- `org_id` 贯穿所有查询；跨组织访问返回 404。
- 角色矩阵（服务端中间件统一判定，前端只做展示）：

| 操作 | owner | admin | reviewer | artist |
|---|---|---|---|---|
| 查看 / 下载 | ✓ | ✓ | ✓ | ✓ |
| 上传、提交、加锁 | ✓ | ✓ | ✓ | ✓ |
| 审批通过 / 拒绝 | ✓ | ✓ | ✓ | — |
| 成员与角色管理 | ✓ | ✓ | — | — |
| 组织设置 / 仓库创建 | ✓ | ✓ | — | — |

权限点：`org.settings`、`member.manage`、`repo.create`、`repo.read`、`repo.write`、`submission.review`、`lock.force`；角色映射到权限点，中间件只查点。

**权限粒度（P1）**：**组织级角色**，作用范围 = 组织内全部仓库——不做仓库级 ACL（见 ADR-0010）。一个组织下可建多个仓库（repo，即「项目库」），仓库之间不设权限隔离。

### 5.7 鉴权

- 用户端 Web：会话 Cookie（`allin_session`）；CLI：`Authorization: Bearer <token>`。
- **管理端独立用户体系**：`admin_users` + `admin_sessions`，`/api/v1/admin/*`，与用户端账号互不混用。

### 5.8 存储后端抽象

`StorageDriver { put, get(Range), stat, delete }`；P1 实现 local 与 S3 兼容驱动。

### 5.9 锁与审计

- `locks`：路径级独占锁，带过期时间；他人持锁时禁止修改 / 提交。
- `audit_logs`：登录、提交、审批、权限变更等关键操作。

### 5.10 平台配置与配额

- **注册开关**：`settings['registration.enabled']`（**默认关闭**），管理端可开启 / 关闭公开注册；关闭时用户端 `POST /auth/register` 被拒（`403 REGISTRATION_DISABLED`）。
- **组织配额**：`orgs.quota_object_size`（单对象大小上限）、`orgs.quota_storage`（容量空间上限），`NULL` 表示不限；管理端可修改任意组织的配额。
- **默认组织配额**：`settings['quota.default_object_size']` / `settings['quota.default_storage']`，新建组织时抄入初始值；管理端可修改。
- **超限**：超过对象大小上限或写满容量空间 → `403 QUOTA_EXCEEDED`。

### 5.11 管理端权限范围

管理端（独立账号体系）可管理**所有组织**：组织本身、组织用户及其角色权限、组织配额、平台配置（注册开关、默认配额）与审计日志。

### 5.12 管理员引导（bootstrap）

- 首次启动：环境变量 `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` 在尚无管理员时创建首个管理员。
- 管理端提供一次性引导流程（尚无管理员 / 尚未引导时可用；完成后不可重复）。
- 引导只创建首个管理员，不创建组织或业务数据。

### 5.13 并发与事务约定

- 修订号：`repos.next_revision` 原子自增（`UPDATE ... RETURNING`），`UNIQUE(repo_id, number)` 兜底。
- merge：事务内校验 `base_revision === head`、写 revision / tree / submission 状态 / 审计。
- 对象写入：写临时文件 → 校验 sha256 → 原子 rename；失败不留残件。
- SQLite：WAL + busy_timeout，写事务串行化。

### 5.14 错误与恢复约定

- 统一错误结构 `{ error: { code, message, details? } }`（见 `docs/API.md`）。
- 写操作失败回滚，不留半截状态；上传中断的临时文件由清理机制回收。

## 6. 部署

AllinAssets 是自部署产品：域名 / 对外地址由部署方自行决定，文档不写死具体域名。

- 单机单进程：`bun run apps/server/src/index.ts`（Bun.serve 同时下发 API 与已构建的 SPA 静态文件）。
- 数据：`bun:sqlite` 数据库文件 + 对象存储目录（或 S3 兼容桶）。
- 配置（环境变量）：

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `3000` | 服务端监听端口 |
| `DATABASE_PATH` | `./data/allin.db` | bun:sqlite 数据库文件 |
| `STORAGE_DRIVER` | `local` | `local` 或 `s3` |
| `STORAGE_ROOT` | `./data/objects` | 本地对象目录（`local` 时） |
| `S3_ENDPOINT` / `S3_BUCKET` / `S3_REGION` | — | S3 兼容存储（`s3` 时） |
| `S3_ACCESS_KEY` / `S3_SECRET_KEY` | — | S3 凭据 |
| `PUBLIC_URL` | — | 对外地址（由部署方设置） |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` | — | 首次启动创建首个管理员 |

- 对外地址：同源提供 用户端 `/`、管理端 `/admin`、API `/api/v1`；`PUBLIC_URL` 由部署方设置为自己的地址。
- 测试期：`cloudflared tunnel --url http://localhost:3000` 暴露 https 地址。
- 正式：反向代理 + HTTPS，服务端只监听 `127.0.0.1:3000`。

## 7. 关键裁决与不做项

- [ADR-0001](adr/0001-full-stack-typescript-bun.md)：全栈 TypeScript + Bun 运行时
- [ADR-0002](adr/0002-centralized-versioning.md)：集中式版本模型（服务端唯一真源）
- [ADR-0003](adr/0003-content-addressed-object-storage.md)：内容寻址对象存储 + 可插拔存储后端
- [ADR-0004](adr/0004-multi-tenant-org-and-admin.md)：多租户以组织为边界、管理端独立用户体系
- [ADR-0005](adr/0005-shadcn-ui-component-library.md)：统一组件库 shadcn/ui + Tailwind
- [ADR-0006](adr/0006-shared-spa-web-electron.md)：用户端 Web 与 Electron 共用同一套 SPA
- [ADR-0007](adr/0007-submission-approval-workflow.md)：提交入主线经由审批单（submission）
- [ADR-0008](adr/0008-admin-managed-quota-and-settings.md)：平台配置、组织配额与组织用户管理由管理端统一管控
- [ADR-0009](adr/0009-admin-bootstrap.md)：管理员引导：环境变量首建 + 管理端一次性引导
- [ADR-0010](adr/0010-p1-permission-granularity-org-level.md)：P1 权限粒度为组织级（不做仓库级 ACL）

当前不做：代码托管、Git 协议兼容、实时协同编辑、计费系统。

## 8. 架构图

### 8.1 总体架构

```mermaid
flowchart LR
  subgraph client[客户端]
    CLI["CLI aa"]
    WEB["用户端 SPA"]
    ADMIN["管理端 SPA"]
    DESK["Electron 壳（P2）"]
  end
  subgraph server["apps/server（Bun + Hono 单进程）"]
    API["/api/v1/* API"]
    STATIC["用户端工作台与版本化的 Vite 资源"]
    PIPE["认证 → org → 权限 → zod → handler"]
    DB[("bun:sqlite")]
    ST[("StorageDriver local / S3")]
  end
  CLI --> API
  WEB --> API
  ADMIN --> API
  DESK --> WEB
  API --> PIPE
  PIPE --> DB
  PIPE --> ST
  WEB --> STATIC
  ADMIN --> STATIC
```

### 8.2 租户 → 仓库 层级

```
org（租户，权限边界）
├── repo（仓库 = 项目库，平级、可多个）
│    ├── revisions（r1 → r2 → r3 …）
│    │     └── tree_entries（path → sha256, size）
│    ├── submissions（审批单）→ reviews
│    └── locks
├── repo …
└── org_members（owner / admin / reviewer / artist）

所有业务表带 org_id；权限 = 组织级角色（作用该 org 的全部 repo）
```

### 8.3 数据模型（ER）

```mermaid
erDiagram
  ORGS ||--o{ ORG_MEMBERS : "has"
  USERS ||--o{ ORG_MEMBERS : "belongs"
  ORGS ||--o{ REPOS : "owns"
  REPOS ||--o{ REVISIONS : "has"
  REVISIONS ||--o{ TREE_ENTRIES : "snapshot"
  TREE_ENTRIES }o--|| OBJECTS : "ref sha256"
  REPOS ||--o{ SUBMISSIONS : "has"
  SUBMISSIONS ||--o{ SUBMISSION_CHANGES : "lists"
  SUBMISSIONS ||--o{ REVIEWS : "has"
  REPOS ||--o{ LOCKS : "has"
  USERS ||--o{ SESSIONS : "has"
  USERS ||--o{ TOKENS : "has"
  ORGS ||--o{ AUDIT_LOGS : "logs"
```

### 8.4 仓库内部：修订快照 + 内容寻址对象

```
revision r3（head）
  tree_entries:  textures/hero.png → ab12…  ·  models/hero.bbmodel → cd34…  ·  sounds/hit.ogg → ef56…

objects（一份内容只存一次）
  ab12…  ← r1、r2、r3 都引用
  cd34…  ← 只有 r3 引用
```

### 8.5 一次提交的生命周期

```
aa status   本地 ↔ .aa/manifest.json（基线修订 + path → sha256）
aa commit   ① 上传缺的对象（batch → PUT，sha256 校验，去重）
            ② 创建 submission（in_review）
reviewer    approve / reject（写 review 记录）
approve     merge → 事务内生成 revision（number = 最新 + 1）
aa update   拉最新修订（有冲突拒绝，不覆盖）
```

### 8.6 Monorepo 结构

```
AllinAssets/
├── apps/
│   ├── server/    # Bun + Hono 服务端（API + 静态资源）
│   ├── app/       # 用户端 SPA
│   ├── admin/     # 管理端 SPA（独立用户体系）
│   ├── cli/       # CLI `aa`
│   └── desktop/   # Electron 壳（P2）
├── packages/
│   └── protocol/  # zod 契约
└── docs/
```

## 仓库发行（ADR-0011）

提交、评审与合并各使用独立的 SQLite immediate 写事务。发行只访问已合并修订的固定文件树。对象读取、摘要校验、生成和上传归档在发行事务外完成，随后在写事务内复查权限与唯一版本，写入 releases 和审计事件。build_tokens 只持有令牌摘要，下载时按组织、仓库、过期时间匹配，不进入用户身份解析。开始下发归档前复查机器凭据并更新最近请求版本及时间。浏览器预检和服务端复用 protocol 中的贴图筛选规则，文件内容只由服务端核验。通用资源包的规则存储在 releases.rules_json。工作台与服务端使用相同的路径映射和冲突检测。服务端分块验证并暂存 ZIP，组织配额检查和对象登记复用上传路径。工作台导出可审阅的 Gradle 脚本和无凭据的单仓库或多仓库版本锁。详见 [M7 发行规格](specs/m7-asset-releases.md)。

## M7 桌面工作区

工作台外壳按用户和组织复用。仓库路由变化仅替换右侧内容，按作用域切换布局。不可变修订树与差异按仓库和修订号缓存。进入暂存区时重新校验个人清单，复用标识未变化的文件。仓库概览不预先下载暂存附件。

对象上传时以内容识别 Blockbench 工程，按组织和摘要写入 model_objects。路径树只为对应的 JSON 路径补充 modelFormat。对缺少索引的历史文件，工作台按需探测。暂存文件由服务端根据私有附件内容单独标注。

工作区通过 React Portal 将现有业务组件放入四个停靠区。面板注册、激活、布局顺序和尺寸由工作区统一处理，URL 继续管理仓库、修订、目录及审批上下文。可持久化布局保存已知工具面板、尺寸、布局方向和折叠状态。文件页签、本地修改、账号凭据和媒体数据不属于布局。Three.js 分包按需加载，隐藏页签暂停媒体，卸载时释放渲染器和贴图。编辑结果经过原有暂存与提交接口，接口协议不变。

`rig.ts` 处理分组、格式版本和可撤销的修改。`rig-pose.ts` 由快速预览和编辑器共用，统一计算父子矩阵和关键帧插值。编辑器更新原文档的指定字段，保留其余数据。Web 运行时无需加载 Blockbench。桌面插件使用宿主原生工程编解码器，与 Web 共享个人暂存协议。

`draft-session.ts` 合并连续修改，`draft-transport.ts` 只发送变更文件。暂存文件存储在独立的 private-drafts 前缀下，不向对象接口登记，账号和仓库由服务端会话与成员关系解析。SQLite 的 workspace_drafts 记录清单、版本和容量。切换快照时在写事务内复查身份、版本与组织配额，成功后回收旧快照不再引用的文件。对象存储和数据库需要一起备份。IndexedDB 仅用于迁移旧版草稿。

delivery_products 保存成品标识、编排修订和目录规则。delivery_archives 保存每版的固定规则、文件数、摘要与归档大小。各来源限定同一组织内的合并修订，生成前检查冲突，归档复用现有流式 ZIP、对象配额与审计。成品版本与单仓发行的版本号独立。见 [M7 工作区](specs/m7-workbench.md)。
