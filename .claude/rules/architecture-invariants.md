# 架构不变量（防架构漂移）

> 以下是本项目锁定的架构约束（依据 `docs/ARCHITECTURE.md` 与 `docs/adr/`）。**违反任一条即为架构漂移。**
> 确需改变某条 → 先写新 ADR 取代旧决策、经确认后再改；**禁止在代码里静默违背**。

## 1. 分层与依赖方向

- `apps/*` 可依赖 `packages/*`，`packages/*` 不得反向依赖 `apps/*`。
- `apps/app`（用户端）与 `apps/admin`（管理端）互不依赖，各自独立构建。
- 服务端不依赖任何前端代码；前端不直接读写数据库或对象存储。
- 只有 `apps/server` 持有数据库连接与对象存储访问；CLI 通过 HTTP API 读写，不直连数据。
- 依赖单向：`protocol`（契约）最底层，`api-client` / `ui` 依赖它；`apps/*` 只依赖 `packages/*`。

## 2. 简单优先（禁用重型件）

- 不引入独立数据库进程（Postgres / MySQL / Redis 等），当前使用 `bun:sqlite`；要换需先写 ADR。
- 不引入重型全栈框架（Next.js / NestJS 等）与重型 UI 套件（Ant Design / MUI 等）。
- 后端不使用 Java / Kotlin 运行时，不使用 Rust 组件（含 Tauri）。
- 一切"以后可能用"的抽象、配置、字段不提前引入，需要时再加。

## 3. 真源与一致性约束

- **服务端是唯一真源**：仓库数据、对象内容、审批状态、权限判定一律以服务端为准；客户端本地不得存在未上送的历史。
- **内容寻址**：对象标识 = `sha256`，对象一旦写入不可修改；上传必须校验摘要。
- **多租户隔离**：业务表全部带 `org_id`，所有查询必须按 `org_id` 过滤；跨租户访问 = 红线。
- **权限只在服务端判定**：前端只做展示层隐藏，不作为鉴权依据。
- **管理端独立用户体系**：管理端账号 / 会话与用户端账号 / 会话互不混用。
- **平台控制面归管理端**：公开注册开关、默认组织配额、组织配额只由管理端（独立用户体系）修改；用户端接口不得改配额与平台配置。

## 4. 技术栈锁定

- 核心平台与 Blockbench 插件使用 TypeScript。FR-29 规划的 Kotlin/JVM 仅限 `integrations/gradle-plugin` 的独立 Gradle 宿主构建，见 [ADR-0012](../../docs/adr/0012-monorepo-integrations.md)。
- 后端：Bun + Hono + Drizzle ORM + `bun:sqlite`。
- 前端：React + Vite + Tailwind CSS + shadcn/ui + TanStack Table + TanStack Query + react-hook-form + zod + lucide-react + sonner。
- CLI：`aa`，TypeScript，`bun build --compile` 单文件可执行。
- 桌面壳：Electron（P2，加载同一套用户端 SPA）。
- TypeScript 包管理使用 bun。

## 红线（出现即停止并先确认）

引入被禁的重型件（外部 DB 进程 / Java 后端 / Rust 组件 / Ant Design 等）· 跨租户访问或绕过服务端权限判定 · 破坏真源 / 一致性（对象可改、客户端持有历史、跳过 sha256 校验）· 擅自换栈（语言 / 框架 / 组件库）· 静默违背任一已接受 ADR。
