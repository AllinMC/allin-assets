# 分层与分包规则

> 适用于 `apps/server` 与 `packages/protocol`；其余端（`apps/app`、`apps/admin`、`apps/cli`）在各自里程碑落地时按同规则套用。

## 1. 服务端分层（apps/server/src）

```
src/
├── index.ts                 # 组合根 / 入口：建 DB → 迁移 → 引导 → 启动 Bun.serve
├── domain/                  # 领域层：纯业务规则（无 IO、无框架、无数据库）
├── application/             # 应用层：用例 / 数据访问（有 IO，不依赖 HTTP 框架）
├── infrastructure/          # 基础设施层：DB、加密、ID 等具体实现
└── interfaces/              # 接口层：HTTP（Hono）
    └── http/
        ├── app.ts           # 应用装配（createApp）
        ├── *-context.ts     # 从请求解析上下文（cookie / bearer）
        ├── http-error.ts    # 统一错误结构
        └── routes/          # 路由（按上下文分文件）
```

**允许的依赖方向（自上而下，单向）：**

- `interfaces` → `application`、`infrastructure`
- `application` → `domain`、`infrastructure`
- `infrastructure` → 只依赖外部库 / 标准库
- `domain` → 只依赖 `packages/protocol` 的纯类型；不得依赖 IO、框架、数据库
- 禁止反向依赖；禁止 `domain` 引用其它三层；禁止 `application` 引用 `interfaces` 或 Hono。

## 2. 层内按上下文字目录（禁止平铺）

- 每一层下面必须按领域上下文再分目录：`auth`、`org`、`admin`、`settings`……不得把多个上下文的文件直接平铺在同一层目录里。
- 一个文件只属于一个上下文；文件名说明其职责（`permissions.ts`、`session.ts`、`membership.ts`、`bootstrap.ts`）。
- 同一上下文跨层出现时，各层目录同名（如 `application/auth/session.ts` ↔ `interfaces/http/auth-context.ts`）。
- `src/` 根只允许放 `index.ts`（入口）—— 其他文件一律进目录。
- 新增上下文（后续的 `repo`、`submission`、`lock` 等）时：在 `domain/`、`application/`、`interfaces/http/routes/` 下各建同名目录 / 对应文件。

## 3. packages/protocol：按上下文分目录 + 出口

```
src/
├── common/     # 通用 schema（ULID / slug / sha256 / 时间）
├── auth/       # 用户、令牌
├── admin/      # 管理端登录 / 引导、平台配置
├── org/        # 组织、成员
├── repo/       # 仓库、修订
├── submission/
├── object/
├── lock/
└── index.ts    # 根出口：export * 各上下文
```

- 每个上下文目录有 `index.ts` 出口；**外部只能从 `index.ts` 导入**，不直接引用内部文件。
- 根 `index.ts` 再导出所有上下文（外部统一从 `@allin-assets/protocol` 导入）。
- 新增上下文同样建目录 + `index.ts`，并在根 `index.ts` 增加一行导出。

## 4. 命名

- 目录与文件名：小写单词或 kebab-case；类型 PascalCase，函数 / 变量 lowerCamelCase（沿用 TS 惯例）。
- `*-context.ts` 只用于 interfaces 层从请求提取上下文（cookie / bearer）。
- 测试：`test/` 下 `*.test.ts`，文件名与被测对象对应（当前保持平铺；测试变多后再按上下文分目录）。

## 5. 现在不做的

- 不引入仓储（Repository）接口抽象层 —— application 直接用 Drizzle 访问数据库。
- 不做聚合根 / 领域事件 / CQRS / 事件溯源等重型模式。
- 前端 / CLI 的目录结构在各自里程碑（M6 / M7 / M8）按同样「按上下文分子目录」的规则套用。
