# 功能规格：M3 仓库 / 对象存储 / 传输

> 状态：开发中　·　关联 PRD：FR-04、FR-05、FR-06（并落地 FR-27 的配额校验部分）　·　分支：feature/m3-repo-object-storage

## 1. 背景与目标

第一期 M3：组织下建资产仓库（repo）并浏览路径树；落地内容寻址对象存储（按组织隔离、sha256 去重、上传校验）与可插拔存储后端（local 磁盘 + S3 兼容）；提供类似 LFS 的批量协商 + `PUT/GET` 传输并支持 `Range`；上传时执行组织配额校验（单对象大小 / 容量空间，`NULL` = 不限）。

## 2. 需求（要什么）

- 仓库：`GET/POST /api/v1/orgs/{org}/repos`、`GET /api/v1/orgs/{org}/repos/{repo}`、`GET .../tree?rev=&path=`；创建仓库需要 `repo.create`；非成员 404；artist 建库 403。
- 路径树：按修订读取（缺省最新）；`path` 过滤目录 / 文件；空仓库返回修订 0 的空树；修订不存在 404。
- 对象存储：
  - 对象标识 = 内容 sha256；**按组织隔离**：`objects` 表主键 `(org_id, sha256)`，存储键 `orgs/{orgId}/objects/{ab}/{cd}/{sha256}`。
  - 上传流式暂存并计算 sha256，摘要不匹配 → 422 `VALIDATION_FAILED`；同组织同内容自动去重（不重复占配额）。
  - `StorageDriver` 抽象：`put / get(Range) / stat / delete`；P1 实现 local 磁盘与 S3 兼容（Bun.S3Client）。
- 传输：`POST .../objects/batch`（upload 返回 `actions.upload.href`；download 返回 `actions.download.href`，不存在给 `error.code = NOT_FOUND`）+ `PUT/GET .../objects/{sha256}`；GET 支持单段 `Range`（206 / 416）。
- 配额：`orgs.quota_object_size` / `orgs.quota_storage`；超限 → 403 `QUOTA_EXCEEDED`（batch 预检 + PUT 权威校验）；`NULL` = 不限。
- 范围内：以上 API、存储驱动、配置（`STORAGE_DRIVER` / `STORAGE_ROOT` / `S3_*`）与测试。
- 不做（范围外）：submission / merge / revision 生成（M4）、预览（M7）、管理端修改组织配额界面（M8，本批只落配额校验与默认配额抄入）。

## 3. 设计（怎么做）

- 迁移：`objects` 表重建为 `(org_id, sha256)` 主键（旧骨架表无数据）；`storage` 列存对象键。
- 领域：`domain/org/quota.ts`（配额判定纯函数）、`domain/object/key.ts`（对象键生成）。
- 基础设施：`infrastructure/storage/{driver,local,s3,staging}.ts`、`infrastructure/config.ts`（环境变量 → 配置）。
- 应用：`application/repo/{repo,tree}.ts`、`application/object/{object,upload}.ts`。
- 接口：`interfaces/http/routes/{repos,objects}.ts`、`interfaces/http/range.ts`；`createApp(db, { storage })`。
- protocol：`repoInfoSchema`、`treeQuerySchema`、`treeResponseSchema`、`objectBatchActionSchema`、`objectBatchResultSchema`、`objectBatchResponseSchema`、`objectInfoSchema`。

## 4. 任务拆分

- [x] protocol 增补仓库信息 / 路径树 / batch 响应契约
- [x] `objects` 表按组织隔离 + 迁移
- [x] StorageDriver 接口 + local 驱动 + S3 兼容驱动 + 配置加载
- [x] 仓库 CRUD / 路径树接口
- [x] 对象 batch / PUT / GET（Range、sha256 校验、去重）
- [x] 配额校验
- [x] 测试：storage（含假 S3 服务）、repo、objects
- [x] 文档同步：PRD、ARCHITECTURE、API、CHANGELOG

## 5. 验收标准

- 仓库：owner 建库 201、重复 slug 409；artist 建库 403；非成员 404；列表 / 详情带 `latestRevision`。
- 路径树：空仓库 `{ revision: 0, entries: [] }`；按 `rev` / `path` 过滤；不存在修订 404。
- 对象：batch 返回上传地址 → PUT 上传 → GET 下载字节一致；Range 206、越界 416；同内容再 batch 不给上传地址（去重）；sha 不匹配 422 不落库。
- 配额：超单对象大小 / 超容量 → 403 `QUOTA_EXCEEDED`；`NULL` 不限。
- 存储：local 与 S3 兼容驱动都能存取 / Range / 删除同一对象（集成测试，S3 用假服务验证）。
- 跨租户：非成员访问仓库 / 对象 404；对象按组织隔离（同 sha 在另一组织不可见）。
- `bun test` / `bun run typecheck` / `bun run lint` / `bun run format:check` 全绿。

## 6. 风险 / 待定

- S3 驱动上传走 `client.write(key, Response(stream))`；超大文件的内存占用待实测（P1 默认 local）。
- 组织配额修改接口在 M8 管理端落地；M3 只做校验与默认配额抄入（M2 已有）。
- `tree` 的 `path` 过滤是扁平前缀匹配（非逐层目录列表），后续 CLI / Web 需要时再补充。
