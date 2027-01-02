# AllinAssets

> 集中式、多租户的游戏资产管理平台：服务端为唯一真源，提供 git 式 CLI、审批流、资产预览与可插拔存储后端。

## 状态

**开发中**。用户工作台支持自定义打包规则、模型和音效等资源发行、多个仓库的 Gradle 同步。发布者可从已合并修订生成固定版本，构建系统使用仓库级只读令牌下载。参见 [M7 发行流程](docs/specs/m7-asset-releases.md)。

## 架构一览

- 后端 `apps/server`：Bun + Hono + Drizzle + bun:sqlite，提供 HTTP API。开发时由 Vite 代理 API，部署时将前端静态资源和 API 放在同一域名。
- 用户端 `apps/app`：React + Vite SPA（浏览器直接用；后续可被 Electron 壳加载）。
- 管理端 `apps/admin`：独立用户体系的平台管理界面。
- CLI `apps/cli`：`aa` 命令，git 风格命令、集中式工作副本。
- 共享包 `packages/{protocol,api-client,ui}`：zod 契约、类型化 API 客户端、shadcn/ui + Magic UI 组件与 Tailwind 主题。

## 能力

- 多租户组织（org）→ 账号 → 角色 → 权限分级
- 仓库、修订、内容寻址对象存储（sha256）
- 集中式工作副本与 `aa` CLI（clone / status / add / commit / log / diff / update）
- 审批流（submission → review → merge）
- 资产预览：图片 / 模型（bbmodel）/ 音频
- 用户端 Web 工作台支持组织与仓库导航、全局搜索、修订切换、文件锁、审批及发行。资源管理器支持目录树、分类、收藏、双目录视图、多选、批量操作和可编辑地址栏。
- 工作台可拖动页签、切换横向页签与纵向折叠、调整分隔线及恢复布局。单击快速预览，双击进入编辑区。
- 暂存区支持多修改列表、目录和 ZIP 导入、路径调整与部分提交。服务端按账号和仓库保存私有文件、路径及提交说明。
- 存储后端：本地磁盘、S3 兼容（可插拔）
- 管理端（独立用户体系）

## 结构

```
apps/
  server/     # Bun + Hono 服务端
  app/        # 用户端 SPA（shadcn/ui + Magic UI）
  admin/      # 管理端 SPA
  cli/        # aa CLI
  desktop/    # Electron 壳（P2）
packages/
  protocol/    # zod 契约
  api-client/  # 类型化 API 客户端
  ui/          # shadcn/ui + Magic UI 组件、Tailwind 主题
docs/          # PRD / ARCHITECTURE / API / OPERATIONS / ADR / specs
```

> 已实现：server / app / cli / protocol / api-client / ui（M1–M7）；`apps/admin` 仍为骨架（M8），`apps/desktop` 为 P2。

## 文档导航

- [持续集成、隐私检查与本地复现](docs/CI.md)

- 需求：[`docs/PRD.md`](docs/PRD.md)
- 架构：[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- 接口：[`docs/API.md`](docs/API.md)
- 运维：[`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- 安全：[`SECURITY.md`](SECURITY.md)
- 决策：[`docs/adr/`](docs/adr/)
- 演进与维护：[`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md)
- 变更史：[`CHANGELOG.md`](CHANGELOG.md)

## 工作区

参见 [M7 工作区与素材调试](docs/specs/m7-workbench.md)。桌面端支持跨区拖动面板、双击打开素材页签、BBModel 骨骼变换与关键帧编辑、OGG 波形、字体试排及基础编辑。可视化修改与通过校验的 BBModel 源码自动暂存。等到「已同步到服务器」即可从另一浏览器或同一服务的另一个入口登录，在「我的暂存」中继续编辑。

首页「我的资源包」直接下载完整 ZIP。仓库「成品编排」把多个仓库的已合并目录组合为一个或多个独立版本的成品，可查看来源、反查包内文件和回溯历史版本。原有单仓发行与 Gradle 锁文件继续可用。

## 快速开始

```bash
bun install
bun run build:web
HOST=127.0.0.1 bun run apps/server/src/index.ts
```

访问 `http://127.0.0.1:3000` 即可打开工作台。需要前端热更新时在另一个终端执行 `cd apps/app && bun run dev`。开发代理默认连接本机 3000 端口。账号和管理员初始化见 [运维说明](docs/OPERATIONS.md)。

### Blockbench 桌面插件

[安装与使用指南](integrations/blockbench/README.md) · [工作规格](docs/specs/m10-blockbench.md)。从本仓库运行 `bun run build:blockbench`，在 Blockbench 加载生成的 `allin_assets.js`。在「文件 → AllinAssets · 仓库模型」登录个人账号，打开 BBModel 或模型 JSON。编辑自动同步到个人暂存，审批和合并留在工作台。

### 发行与 Gradle 构建

在仓库「资源发行」选择版本，点「接入 Gradle」，可添加多个仓库并分别选版本，再下载项目脚本与版本锁。脚本使用 Gradle 自带的 Maven 仓库与请求头鉴权，支持 Kotlin DSL 和 Groovy。仓库管理员可在「构建密钥」为各环境分配独立只读密钥，查看最近请求和撤销访问。详见 [操作步骤与回退](docs/specs/m7-asset-releases.md)。

生产版浏览器回归测试使用独立的临时数据库、用户、对象目录与回环端口。首次执行前安装 Chromium。

```sh
bunx playwright-core install chromium --only-shell
bun run test:web
```

## 约定

协作与提交约定见 [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) 与 [`.claude/rules/`](.claude/rules/)。

## 许可

内部项目，保留所有权利。见 [`LICENSE`](LICENSE)。
