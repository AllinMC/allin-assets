# 功能规格：M2 账号 / 组织 / 权限

> 状态：开发中　·　关联 PRD：FR-01、FR-02、FR-03、FR-25、FR-26（并触及 FR-27 的默认配额）　·　分支：feature/m2-account-org-permission

## 1. 背景与目标

第一期 M2：把账号体系（注册 / 登录 / 会话 / CLI 令牌）、组织与成员、角色→权限点判定、平台配置（公开注册开关、默认组织配额）与管理员引导落下来。

## 2. 需求（要什么）

- 用户注册：受 `settings['registration.enabled']` 控制（**默认关闭**）；关闭时返回 `403 REGISTRATION_DISABLED`。
- 登录 / 登出 / 当前用户（Cookie 会话 `allin_session`）。
- CLI 个人访问令牌：创建（明文只返回一次）/ 列表 / 删除；`Authorization: Bearer <token>` 可鉴权。
- 组织：创建（创建者为 `owner`）、查看、成员列表、按 email / userId 添加成员、改角色、移除成员。
- 角色与权限点：`owner / admin / reviewer / artist` → `org.settings`、`member.manage`、`repo.create`、`repo.read`、`repo.write`、`submission.review`、`lock.force`；服务端中间件判定。
- 平台配置（管理端）：`registration.enabled`、`quota.default_object_size`、`quota.default_storage` 的读写。
- 管理员引导：环境变量 `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` 首次启动创建首个管理员；`POST /api/v1/admin/bootstrap` 一次性引导（已有管理员则 409）。
- 管理端独立账号体系：`admin_users` / `admin_sessions`（Cookie `admin_session`）+ 管理端登录 / 登出。
- 范围内：以上后端 API 与测试；管理端 / 用户端的 UI 留给 M7、M8。
- 不做（范围外）：仓库 / 对象存储（M3）、配额的实际校验（M3）、审计日志（M5）。

## 3. 设计（怎么做）

- 基础设施：`apps/server/src/infrastructure/` 下 `ids.ts`（ULID 风格主键）、`crypto.ts`（随机令牌、sha256）。
- 领域与用例：`domain/org/permissions.ts`（角色→权限点）；`application/settings/settings.ts`（平台配置读写）、`application/auth/session.ts`（请求 → 用户解析）、`application/org/membership.ts`（组织成员关系 / 权限助手）、`application/admin/bootstrap.ts`、`application/admin/admin-session.ts`（管理员引导与会话）。
- 接口层：`apps/server/src/interfaces/http/routes/` 下 `auth.ts`、`orgs.ts`、`admin.ts`；`interfaces/http/app.ts` 挂载 `/api/v1/auth`、`/api/v1/orgs`、`/api/v1/admin`；`createApp(db)` 接收 `AppDb`。
- `packages/protocol` 增补：`adminLoginRequestSchema`、`adminBootstrapRequestSchema`、`platformSettingsSchema`、`patchPlatformSettingsRequestSchema`。
- 表已由 M1 建好（users / sessions / tokens / orgs / org_members / settings / admin_users / admin_sessions）。
- 会话 / 令牌只存哈希（sha256）；密码用 `Bun.password.hash`（argon2id）。
- 注册开关默认关闭；新建组织时把默认配额抄入 `orgs.quota_object_size` / `quota_storage`。

## 4. 任务拆分

- [x] protocol 增补管理端 / 平台配置的 zod 契约
- [x] lib：ids / crypto / http / permissions
- [x] services：settings / auth / org / bootstrap
- [x] routes：auth（注册/登录/登出/me/tokens）、orgs（组织 + 成员）、admin（登录/引导/settings）
- [x] app.ts 挂载 + index.ts 启动时 `ensureBootstrapAdminFromEnv`
- [x] 测试：注册开关、登录会话、令牌、组织与成员、权限拒绝、管理员引导与 settings
- [x] 文档同步：PRD 状态、ARCHITECTURE、API、CHANGELOG

## 5. 验收标准

- 注册开关关闭时 `POST /auth/register` → 403 `REGISTRATION_DISABLED`；打开后注册成功。
- 注册 → 登录（拿到 `allin_session` Cookie）→ `GET /auth/me` 返回用户与所属组织。
- 创建令牌后可用 `Authorization: Bearer <token>` 调 `/auth/me`；删除后失效。
- 注册 → 建组织 → 加成员 → 改角色 → 移除成员 全流程通过。
- 权限：artist 调 `POST /orgs/{org}/members` → 403 `FORBIDDEN`；跨租户访问 → 404。
- 管理员引导：无管理员时 `POST /admin/bootstrap` 成功；再次调用 → 409。环境变量首建可用。
- 管理端登录后 `GET/PATCH /admin/settings` 生效；未登录 401。
- `bun test` / `bun run typecheck` / `bun run lint` / `bun run format:check` 全绿。

## 6. 风险 / 待定

- 注册开关默认值：定 **关闭**（自部署产品，默认不开放公开注册）。
- 组织 `GET /orgs/{org}` 的「用量」字段（M3 才有对象），M2 先只返回配额。
- 管理端管理组织 / 组织用户的接口：留给 M8（本批只做管理员账号、引导与平台配置）。
