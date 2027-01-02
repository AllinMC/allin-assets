# 接口契约：AllinAssets

> 对外接口的单一真源。始终原地更新到当前契约。

## 1. 通用约定

- 协议：HTTPS JSON REST，基路径 `/api/v1`。
- 认证：用户端 Web 用会话 Cookie（`allin_session`）；CLI 用 `Authorization: Bearer <token>`；管理端使用独立的 `admin_session` 会话体系（`/api/v1/admin/*`）。
- 多租户：租户级资源一律走 `/api/v1/orgs/{org}/...`，`{org}` 为组织 slug；跨组织访问统一按 404 处理。
- 时间：ISO 8601（UTC）。
- 分页：`?limit=&cursor=`，响应 `{ "items": [...], "nextCursor": "..." }`。
- 请求与响应体使用 JSON；二进制对象流用 `application/octet-stream`。

## 2. 错误约定

统一结构：

```json
{ "error": { "code": "FORBIDDEN", "message": "…", "details": {} } }
```

- `401 UNAUTHENTICATED`：未登录、令牌无效或过期。
- `403 FORBIDDEN`：已登录但无权限（角色不足）。
- `403 REGISTRATION_DISABLED`：公开注册已被管理端关闭。
- `403 QUOTA_EXCEEDED`：超过组织的对象大小 / 容量配额。
- `404 NOT_FOUND`：资源不存在（含跨租户访问，统一按 404 处理）。
- `409 CONFLICT`：状态冲突（如重复审批、已被锁）。
- `416 RANGE_NOT_SATISFIABLE`：对象下载的 `Range` 无法满足（附 `Content-Range: bytes */<size>`）。
- `422 VALIDATION_FAILED`：请求体校验失败（zod）、sha256 不匹配等。

## 3. 端点 / 方法

### 认证（用户端）

- **POST** `/api/v1/auth/register`：`{ email, password, displayName }` → `{ user }`。受管理端的公开注册开关控制（关闭时 403 REGISTRATION_DISABLED）。
- **POST** `/api/v1/auth/login`：`{ email, password }` → 设置会话 Cookie。
- **POST** `/api/v1/auth/logout`：清除会话。
- **GET** `/api/v1/auth/me` → 当前用户与所属组织。
- **POST** `/api/v1/auth/tokens`：`{ name, expiresAt? }` → `{ id, token }`（明文只返回一次）。
- **GET** `/api/v1/auth/tokens` / **DELETE** `/api/v1/auth/tokens/{id}`。

### 组织（租户）

- **GET** `/api/v1/orgs`：我所属的组织。
- **POST** `/api/v1/orgs`：`{ slug, name }` 创建组织（创建者为 owner）。
- **GET** `/api/v1/orgs/{org}`：组织信息（含配额与用量）→ `{ org, role, usage: { storageUsed, objectCount } }`。
- **GET** `/api/v1/orgs/{org}/members`：成员列表。
- **POST** `/api/v1/orgs/{org}/members`：`{ email | userId, role }` 添加成员。
- **PATCH** `/api/v1/orgs/{org}/members/{userId}`：`{ role }`。
- **DELETE** `/api/v1/orgs/{org}/members/{userId}`。

### 仓库

- **GET** `/api/v1/orgs/{org}/repos`：仓库列表 → `{ items: [{ id, orgId, slug, name, latestRevision }] }`。
- **POST** `/api/v1/orgs/{org}/repos`：`{ slug, name }` 创建仓库（需要 `repo.create`；slug 冲突 409）→ `{ repo }` 201。
- **GET** `/api/v1/orgs/{org}/repos/{repo}`：仓库信息 → `{ repo }`（含 `latestRevision`，0 = 尚无修订）。
- **GET** `/api/v1/orgs/{org}/repos/{repo}/tree?rev=&path=`：某修订的路径树（`rev` 缺省最新；`path` 按目录 / 文件过滤；空仓库返回 `revision: 0`）→ `{ revision, entries: [{ path, kind, sha256, size, createdAt, modifiedAt }] }`；`createdAt` 为路径在当前历史中首次出现时间，`modifiedAt` 为内容（sha256）最后一次变化时间，均基于目标修订及之前的修订历史计算。
- **GET** `/api/v1/orgs/{org}/repos/{repo}/commits?limit=`：修订历史（按修订号倒序，默认 50、最大 200）→ `{ items: [{ id, repoId, number, message, authorId, createdAt }] }`。
- **GET** `/api/v1/orgs/{org}/repos/{repo}/commits/{rev}`：单个修订 → `{ revision }`。
- **GET** `/api/v1/orgs/{org}/repos/{repo}/diff?from=&to=`：两个修订间的差异（缺省 from = to - 1、to = 最新；修订 0 视为空树）→ `{ from, to, entries: [{ path, action: "add"|"modify"|"delete", before, after }] }`。

### 对象传输

- **POST** `/api/v1/orgs/{org}/repos/{repo}/objects/batch`：`{ operation: "upload"|"download", objects: [{ sha256, size }] }` → `{ objects: [{ sha256, size, actions: { upload?: { href }, download?: { href } }, error? }] }`。已有对象不给 `upload` 地址（去重）；下载不存在的对象给 `error: { code: "NOT_FOUND" }`；超配额 403 `QUOTA_EXCEEDED`。
- **PUT** `/api/v1/orgs/{org}/repos/{repo}/objects/{sha256}`：流式上传；服务端校验摘要（不匹配 422）；已存在对象直接按去重返回。登记新对象时在事务内重读组织的单文件与总容量限制，超限返回 403。成功 → `{ object: { sha256, size } }`。
- **GET** `/api/v1/orgs/{org}/repos/{repo}/objects/{sha256}`：下载，支持单段 `Range`（206 / 416）；响应头含 `Accept-Ranges: bytes`、`ETag`。

### 提交与审批

- **POST** `/api/v1/orgs/{org}/repos/{repo}/submissions`：`{ title, description?, baseRevision, changes: [{ path, action: "add"|"modify"|"delete", sha256? }] }` 创建审批单（需要 `repo.write`）→ `{ submission }` 201（status = `in_review`）。校验：路径合法且不重复、add/modify 的对象须已上传、路径与基线树状态一致（冲突 409）、变更路径被他人持锁（409）。
- **GET** `/api/v1/orgs/{org}/repos/{repo}/submissions?status=`：审批单列表 → `{ items }`。
- **GET** `/api/v1/orgs/{org}/repos/{repo}/submissions/{id}`：详情（含变更列表与评审记录）→ `{ submission, changes: [{ path, action, sha256? }], reviews: [{ id, reviewerId, verdict, comment?, createdAt }] }`。
- **POST** `/api/v1/orgs/{org}/repos/{repo}/submissions/{id}/reviews`：`{ verdict: "approve"|"reject", comment? }` 评审（需要 `submission.review`；仅 `in_review` 可评审，否则 409）→ `{ review, submission }`。被拒绝后由作者修改并新建审批单重新提交。
- **POST** `/api/v1/orgs/{org}/repos/{repo}/submissions/{id}/merge`：合入主线生成新修订（需要 `submission.review`；仅 `approved` 且 `baseRevision` = 最新修订可合并；变更路径被他人持锁 409）→ `{ revision, submission }`。

### 文件锁

- **GET** `/api/v1/orgs/{org}/repos/{repo}/locks`：当前有效（未过期）的锁 → `{ items: [{ id, repoId, path, holderId, expiresAt }] }`。
- **POST** `/api/v1/orgs/{org}/repos/{repo}/locks`：`{ path }` 独占锁定（需要 `repo.write`；默认 24h；他人持有效锁 409；自己已有锁则续期 200）→ `{ lock }` 201。
- **DELETE** `/api/v1/orgs/{org}/repos/{repo}/locks/{id}`：解锁（持锁人，或拥有 `lock.force` 权限）→ `{ ok: true }`。

### 管理端

以下接口相对于 `/api/v1/admin`。使用独立的管理端 Cookie，禁止混用用户端、个人令牌和构建凭据。写请求应同源。管理页面携带 `X-Admin-Id` 校验当前账号，提供时若与会话不符返回 401。响应不缓存。

| 方法 | 路径 | 输入与结果 |
| --- | --- | --- |
| GET | `/session` | 返回 `{admin, needsBootstrap}`。无登录时 admin 为 null |
| POST | `/bootstrap` | 邮箱、密码和可选 displayName。仅允许创建首位管理员，之后返回 409 |
| POST | `/login`、`/logout` | 登录传入 email 和 password，返回脱敏身份并设置会话。退出撤销当前会话 |
| GET、PATCH | `/settings` | 读取或部分更新 registrationEnabled、defaultQuotaObjectSize、defaultQuotaStorage |
| GET | `/orgs` | 各组织的标识、名称、成员数、配额、对象数及已用字节数，包含暂存用量 |
| POST | `/orgs` | slug、name，加 ownerId 或 ownerEmail 指定一个已有用户。原子创建组织与所有者，继承当前默认配额 |
| GET | `/orgs/{org}` | 返回 org 及服务端角色权限表 roles，路径中的 org 为组织 slug |
| PATCH | `/orgs/{org}` | 只更新提交的 name、quotaObjectSize、quotaStorage。容量均以非负整数字节表示，零为零额度，null 表示不限 |
| POST | `/users/search` | 请求体传 query，按名称片段、账号标识或完整邮箱查找，最多返回 30 项脱敏用户摘要 |
| GET、POST | `/orgs/{org}/members` | 列出成员或按 email、userId 二选一并指定 role 添加已有用户。重复添加返回 409 |
| PATCH、DELETE | `/orgs/{org}/members/{userId}` | 修改 role 或移除成员。成员不存在返回 404，移除或降级最后一名所有者返回 409 |
| GET | `/admin-users` | 管理员标识、显示名、遮挡后的邮箱和创建时间 |
| GET | `/audit-logs` | 按 org、actor、target、action、result、from、until 筛选。返回 items 和 total，默认每页 30 条，limit 为 1 至 100，offset 从零开始 |

审计时间范围使用 UTC ISO 时间，含起点、不含终点。result 取 `success` 或 `failure`。详情只含服务端生成的摘要，文件路径、口令与凭据不进入管理端审计响应。类型及校验规则见[共享协议](../packages/protocol/src/admin/console.ts)。

## 资产发行（FR-28）

以下相对路径以 `/api/v1/orgs/{org}/repos/{repo}` 为根，沿用现有登录凭据。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/releases` | 按发行时间倒序返回 items，包含 version、revision、recipe、files、size、sha256、group、artifact、downloadPath、createdBy、createdAt |
| POST | `/releases` | 传入 `{"revision":1,"version":"1.0.0"}`，成功返回 201 和 release。重复版本 409，修订不存在 404，配额不足或无权 403，校验失败 422 |
| GET | `/build-tokens` | 返回 id、name、createdAt、createdBy、expiresAt、lastUsedAt 和 lastVersion，不包含令牌或摘要 |
| POST | `/build-tokens` | 传入 `{"name":"forge-ci","days":30}`，201 返回元数据及一次性展示的 token |
| DELETE | `/build-tokens/{id}` | 撤销当前仓库的构建令牌 |
| GET / HEAD | `/maven/top/wcpe/allinassets/{org}/{repo}/{version}/{repo}-{version}.zip` | 读取已发行 ZIP，支持本仓库构建令牌的 Bearer 认证。Maven 坐标为 `top.wcpe.allinassets.{org}:{repo}:{version}@zip` |

POST /releases 可额外传入 rules 数组。每条包含 from、to、include 和可选的 exclude，详见[打包规则](specs/m7-asset-releases.md)。提供规则时 recipe 为 resource-bundle-v1，GET 和 POST 的发行记录会返回规则。缺省沿用 minecraft-textures-v1。空规则、零命中、非法路径、碰撞、越限和源文件损坏返回 422。

lastUsedAt 和 lastVersion 初始为 null。服务打开归档后、开始响应 GET 前再次检查有效期与撤销状态并记录时间和版本。记录表示允许下载，不能证明客户端已收全字节。HEAD、无效路径、用户会话及命中本地缓存均不更新构建密钥记录。显式 Bearer 凭据无效时不回退到 Cookie。个人令牌与构建令牌的签发响应均设置 `Cache-Control: no-store`。

下载时使用发行记录返回的完整 downloadPath。Gradle 仓库根为该仓库 API 地址加 `/maven/`，配置 `metadataSources { artifact() }`。服务不提供 POM、版本范围解析或任意 Maven 写入。消费端核对锁定的 ZIP SHA-256。

## 模型类型提示

路径树条目与草稿行可带 `modelFormat`，值为 `bbmodel` 时表示 JSON 内容是 Blockbench 工程。文件的 `kind`、原始路径、对象摘要和打包规则保持原样。旧修订和对比结果可能没有提示。

## M7 个人暂存与成品

以下路径相对于 `/api/v1/orgs/:org`。个人暂存要求仓库写权限，仅当前账号能访问自己的文件。编排和归档写入需要评审权限。读取成品需仓库读权限。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/drafts` | 本人各仓库的待提交数、修改时间和最近模型入口 |
| GET | `/repos/:repo/draft` | 当前账号与仓库的 key 和草稿清单，未保存时 draft 为空 |
| PUT | `/repos/:repo/draft` | 以 version 检查并发，writeId 用于最近一次请求的幂等重试 |
| GET | `/repos/:repo/draft/files/:id` | 只读取当前快照引用的私有文件 |
| GET | `/products` | 当前组织的成品、编排及历史版本 |
| POST | `/products/preview` | 对 ProductSpec 执行文件预检，返回每条规则的命中数与文件去向 |
| PUT | `/products` | 保存 spec 与 revision，新建时 revision 传 0 |
| POST | `/products/:slug/versions` | 传入 revision 和三段式 version 生成不可变归档 |
| GET | `/products/:slug/versions/:version/download` | 下载指定 ZIP，ETag 为归档摘要 |

`X-Draft-Bytes` 指定暂存请求开头 JSON 清单的 UTF-8 字节数，后面按行顺序连续发送没有 blob 标识的文件内容。blob 只能引用同一账号同一仓库当前版本的内容。清单最多 16 MiB，文件总量最多 1 GiB 和 32768 条，仍受请求大小和组织配额限制。保存时按最新配额复查新文件大小和组织总用量。配额收紧后，仅复用原有文件且暂存总量不增加时，仍可删除文件或修改说明。冲突返回 409。编排最多 64 条映射，归档最多 32768 个素材和 1 GiB 源文件。数据结构见 [workspace.ts](../packages/protocol/src/workspace.ts)。
