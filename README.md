# AllinAssets

> 集中式、多租户的游戏资产管理平台：服务端为唯一真源，提供 git 式 CLI、审批流、资产预览与可插拔存储后端。

## 状态

**开发中** —— 当前为文档与治理脚手架初始化（v0.1.0），代码尚未开始。

## 架构一览

- 后端 `apps/server`：Bun + Hono + Drizzle + bun:sqlite，同时下发 API 与前端静态资源。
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
- 用户端 Web 工作台（桌面 / Web）：图标导轨 + 唯一侧栏位置（根路径默认进入组织首页 `/:org`，GitHub 组织页层级：组织头 + 概览 / 仓库 / 成员 / 设置标签、热门仓库 / 仓库列表、组织信息 / 成员侧栏，首页 / 组织首页侧栏为「仓库 / 待审批」两段式原位收件箱（仓库筛选、新建仓库弹窗、仓库行进入仓库 / 工作台直达；待审批聚合深链），组织设置内置到组织页「设置」标签；仓库页面顶部「组织 / 仓库」面包屑可下拉切换仓库，仓库页侧栏为「待审批 / 文件锁」两段式收件箱（管理文件锁弹窗）；抽屉头部按钮均为实际功能（搜索 / 工作台 / 上传 / 更多操作 / 页内组织设置等）；工作台资源管理器；设置分组导航（仅个人 / 产品）；底部组织 / 账号入口；导轨按页面高亮选中态），`/studio/props` 为素材库页面（默认卡片网格，搜索 / 分类筛选 / 紧凑视图，概览与修订记录标签，进入仓库资源 `/:org/:repo` / `/:org/:repo/assets`）；资源管理与版本管理统一工作台（缩略图 / 图标 / 列表视图、预览 / 版本 / 审批详情、变更 / 历史 / 审批抽屉、修订切换）、`/settings` 设置页（个人 / 产品分组与设置搜索）、Search Everywhere（双击 Shift 或 ⌘K，分类标签）、Magic UI 动效（MagicCard / DotPattern / BlurFade / ShimmerButton / BorderBeam / AnimatedGradientText / NumberTicker）、系统拖拽上传；素材库与工作台统一素材多选（Ctrl/⌘ 点选、Shift 连选、⌘/Ctrl+A 全选）与右键操作菜单、上传并提交入口；工作台底部状态栏支持点击跳转与悬浮详情（素材范围统计 / 已选择 / 待审批 / 文件锁 / 当前修订）；资源管理器对齐 Windows：主导航独立入口、当前目录文件夹 / 文件浏览、后退 / 前进 / 上级导航、文件创建 / 修改时间与详细信息列表列排序；顶部复用「组织 / 仓库」面包屑并可下拉切换仓库（留在资源管理器）；底部组织 / 账号弹层改为组织卡、内联组织切换与带头像的账号区；工作台顶部合并组织 / 仓库与目录路径为 Windows 风格地址栏并精简工具栏，双击文件在右侧可收纳预览 dock 中按页签打开，底部变更面板增加新增 / 修改 / 删除摘要与清晰变更行；工作台地址栏补充完整地址提示与复制当前地址，版本下拉展示修订说明、当前主线 / 历史快照、作者、时间与正在查看标记，历史版本警示高亮并隐藏上传快捷操作；侧栏资源管理器顶部新增打开暂存目录 / 新建修改列表、多选文件、整文件夹、上传 ZIP 快捷操作；上传并提交弹窗支持多个按仓库隔离的修改列表（新建 / 切换 / 关闭、路径可编辑、条目可移除、拖拽入区）、多选文件、整文件夹与 ZIP 自动解压（stored / deflate），退出登录清空暂存；暂存区升级为独立目录路由 `/:org/:repo/staging`（多个修改列表标签、直接编辑路径 / 移除、多选文件 / 整文件夹 / ZIP 自动解压、直接填写提交说明并上传提交，右侧带版本管理面板与历史修订链接）；资源管理器侧栏改为 Windows 资源管理器风格「快速访问·收藏」（localStorage 按仓库持久化星标，默认固定暂存区与版本管理）、「此仓库」（全部素材 / 暂存区 / 版本管理）、分类与可收藏目录树，版本管理可从侧栏或暂存目录一键进入工作台历史视图与指定修订；侧栏支持收藏项拖拽排序、将导航 / 分类 / 目录拖入快速访问固定，快速访问 / 此仓库 / 分类 / 目录分组可展开与收起，收藏顺序与折叠状态按仓库本地持久化；右键菜单补齐文件夹右键（打开 / 复制路径 / 全选）、多选复制多个 SHA-256 与全选当前列表；修改列表支持勾选素材移动到已有 / 新建修改列表、批量移除与仅提交所选，分批提交审批；暂存区支持 `?dir=` 目录浏览（按目标路径聚合文件夹、面包屑 / 上级返回、空目录提示与当前目录上传落位），左侧栏按当前修改列表生成暂存目录树并支持 `staging-dir` 收藏联动；工作台与暂存页侧栏快捷上传、拖拽 / 上传弹窗按当前目录自动拼接目标路径并跳转对应暂存目录；暂存区页面采用 Windows 资源管理器式布局（目录 / 文件卡片与列表视图、面包屑与上级、左侧暂存目录树联动、右侧详情预览 / 目标路径编辑 / 移除），顶部组织 / 仓库栏与路径地址栏分离，地址栏支持双击 / Ctrl·⌘+L 编辑、Enter 跳转、Esc 取消、复制地址与无效路径提示；修改列表通过下拉菜单新建 / 切换 / 删除，提交审批弹窗支持仅提交所选与提交当前修改列表；缩略图加载失败自动回退文件类型图标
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

- 需求：[`docs/PRD.md`](docs/PRD.md)
- 架构：[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- 接口：[`docs/API.md`](docs/API.md)
- 运维：[`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- 安全：[`SECURITY.md`](SECURITY.md)
- 决策：[`docs/adr/`](docs/adr/)
- 演进与维护：[`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md)
- 变更史：[`CHANGELOG.md`](CHANGELOG.md)

## 快速开始

```bash
bun install
bun run apps/server/src/index.ts
```

> 代码尚未开始；这是规划中的启动方式。

## 约定

协作与提交约定见 [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) 与 [`.claude/rules/`](.claude/rules/)。

## 许可

内部项目，保留所有权利。见 [`LICENSE`](LICENSE)。
