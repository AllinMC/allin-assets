# 运维手册：AllinAssets

> 部署、升级、备份恢复、回滚、排障的操作指南。运维方式变化时更新。

## 1. 部署

前置依赖：Bun（版本见 `package.json` / `bun.lock`）。无需外部数据库。

配置（环境变量，可放 `.env`，不入库）：

- `HOST` 指定监听地址。默认 `0.0.0.0`，仅供本机使用时设为 `127.0.0.1`。
- `WEB_ROOT` 默认为项目的 `apps/app/dist`。启动前执行 `bun run build:web`，也可配置为独立的 Vite 产物目录。若没有构建产物，根路径返回 API 文本。
- `ADMIN_ROOT` 指向管理端构建目录，默认 `apps/admin/dist`。管理入口为 `/admin/`，API 在 `/api/v1/admin/`。在代理层同时限制这两处入口，保留原始 Host 与 HTTPS 来源，禁止记录请求体和 Cookie。不要把管理入口暴露到公开隧道。
- `PORT`：服务端监听端口（默认 3000）。
- `DATABASE_PATH`：`bun:sqlite` 数据库文件路径。
- `STORAGE_DRIVER`：`local`（默认）或 `s3`。
- 本地存储：`STORAGE_ROOT`（对象目录）。
- S3：`S3_ENDPOINT`、`S3_BUCKET`、`S3_ACCESS_KEY`、`S3_SECRET_KEY`、`S3_REGION`。

启动：

```bash
bun install --frozen-lockfile
bun run build:web
bun run --cwd apps/admin build
bun run --smol apps/server/src/index.ts
```

健康检查：`GET /health`（200 表示存活）。

首次部署时先限制访问，从受控环境提供 `BOOTSTRAP_ADMIN_EMAIL` 与 `BOOTSTRAP_ADMIN_PASSWORD`，或在本机打开管理端完成一次性引导。确认登录并移除临时引导配置后再开放受信任的访问入口。不要复用用户工作台的密码。创建组织需要一个已注册的用户担任所有者。

升级前备份数据库、对象目录和现有程序。启动时为历史审计表补充结果、摘要与时间索引，不改动已登记对象和草稿。升级后检查管理员会话与用户会话隔离、旧审计及草稿可读性。回滚先切回旧程序和静态文件，避免用旧备份覆盖升级后的新写入。

测试期公网访问（Cloudflare 临时隧道）：

```bash
cloudflared tunnel --url http://localhost:3000
```

用给出的 https 地址访问用户端 / 管理端。

## 2. 升级

`git pull` → `bun install` → `bun test` → `bun run build:web` → 重启服务端进程。若涉及数据结构变更，先备份（见 §3）再启动。

## 3. 数据备份与恢复

- 备份对象：`bun:sqlite` 数据库文件 + `STORAGE_ROOT` 对象目录（或 S3 桶）。
- 备份频率：每次升级前必做；日常按需。
- 恢复：停服务 → 恢复数据库文件与对象目录 → 启动 → 用 `/health` 与一次读请求确认。

### 恢复演练

在测试目录上定期演练一次恢复，记录结论（是否可用、耗时）。

## 4. 回滚

- 代码回滚：`git revert`（不重写已推送历史）；重新部署上一版即可。
- 数据回滚：使用 §3 的备份恢复；跨版本数据结构升级后回滚需先确认兼容性。

## 5. 排障

- `/health` 不返回 200 → 进程未起：看启动日志。
- 上传失败 → 看服务端响应中的 `error.code`；常见：`422 VALIDATION_FAILED`（sha256 不匹配）、`401`（令牌过期）。
- 跨租户访问返回 404 → 属于预期行为（租户隔离按 404 处理）。
- 存储写满 → 检查 `STORAGE_ROOT` 所在磁盘 / S3 配额。

## 发行数据

升级前连同对象存储备份 SQLite。启动时自动新增 releases、build_tokens 表，不回填旧修订。旧版 build_tokens 表将增加两个可为空的下载记录字段，现有密钥仍有效。releases 增加可空的 rules_json 保存自定义规则。通用包按流暂存到系统临时目录，请按并发发行数预留磁盘，单包最多 1 GiB 输入及清单、ZIP 索引开销。恢复后选取历史发行包核对下载摘要。撤销失效环境的构建令牌并重新签发。备份恢复可能带回早先的令牌状态，切换服务前应复核授权。正式服务使用 HTTPS，代理需保留 Authorization 头，禁止记录令牌值。
