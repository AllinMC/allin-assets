# 功能规格：M7 用户端 Web（apps/app）

> 状态：开发中（待 wxys233 验收前端）　·　关联 PRD：FR-11、FR-13　·　分支：feature/m7-user-web

## 1. 背景与目标

第一期 M7：用 **shadcn/ui**（radix-nova，经 shadcn CLI 管理）+ Tailwind v4 + **Magic UI**（组件保留在 `packages/ui`）做用户端 Web SPA：登录 / 注册、组织与仓库、文件浏览与预览（图片 / bbmodel / 音频）、上传并提交审批单、审批（通过 / 拒绝 / 合并）、修订历史与差异。
界面经过重设计：整体参照 **JetBrains IntelliJ IDEA（New UI / Islands）** 的配色与桌面 App 布局——顶部标题栏、左右双侧工具窗口、底部变更面板与状态栏，为后续 Electron 套壳（`apps/desktop`，P2）保持一致的桌面体验；并加入 IDEA 的“灵魂功能”：**Search Everywhere（双击 Shift）** 与**版本控制视图（提交图谱 + log + 提交详情）**。

## 2. 需求（要什么）

- 技术栈：React 19 + Vite + Tailwind v4 + shadcn/ui（组件在 `packages/ui`）+ Magic UI（`packages/ui` 保留导出）+ TanStack Query + TanStack Table（v9 `useTable`）+ react-hook-form + zod + lucide-react + sonner；路由 `react-router-dom`。
- 主题：自写轻量 ThemeProvider（`packages/ui/src/lib/theme.tsx`，**默认跟随系统**，支持浅色 / 深色 / 跟随系统三选，localStorage `allin-theme`，`dark` class 写 `<html>`）。颜色 token 对齐 IntelliJ Islands 主题（深色 `#1E1F22 / #2B2D30 / #2F3136`、强调色 `#3871E1`、选区 `#2A4371`；浅色 `#E9EAEE / #FFFFFF`、选区 `#D0DFFE`），定义于 `apps/app/src/index.css`（`--ide-*` 变量 + 覆写 shadcn 变量）。
- 桌面式外壳（AppShell）：
  - 顶部**标题栏**：主菜单（组织 / 仓库 / 退出）、品牌、工程面包屑（组织 / 仓库）、主线与最新修订 `main rN`、全局搜索入口（`⌘K`）、审批入口与待审批数、主题切换、账号菜单、窗口控制（装饰）。
  - **状态栏**：`main`、`已同步`、待审批数、`UTF-8`、`LF`、版本号。
  - 双击 **Shift**（≤450ms 两次）或 `⌘K` / `Ctrl+K` 唤起 **Search Everywhere**：弹层实时搜索当前仓库的文件（最新修订树）、修订（commits）、提交与审批、当前组织仓库、我加入的组织与常用操作（视图切换 / 主题）；`↑↓` 选择、`Enter` 执行、`Esc` 关闭；支持按空格分词匹配。
- 页面：
  - `/login`：IDE 扁平风格登录 / 注册 Tabs；注册受开关控制（`REGISTRATION_DISABLED` 时提示联系管理员）；登录后跳转 `/`。
  - `/`：组织总览（左侧组织工具窗口 + 中央列表 + 创建组织弹窗）。
  - `/o/:org`：组织页（左侧仓库列表 + 统计 + 仓库列表 + 创建仓库弹窗，需要 `repo.create`）。
  - `/o/:org/r/:repo`：**仓库工作台**，支持 URL 深链参数 `view=files|review|git`、`rev`、`file`、`commit`、`submission`：
    - **文件浏览（files）**：左侧“项目”工具窗口中按目录树展示所选修订的文件（带 `A / M / D` 变更标记与路径过滤）；中央为文件预览（图片 blob URL、音频 `<audio>`、bbmodel canvas 简化等距、文本按行号展示，其余提示下载）；右侧“属性”面板（类型 / 大小 / 修订 / sha256 / 状态 / 下载 / 复制路径）；底部“变更”面板列出该修订相对上一修订的变更（点击跳转文件或转为查看该修订）
    - **提交与审批（review）**：左侧审批队列（待处理筛选、状态 chip）；中央审批详情（描述、变更列表、评审记录、评审意见 + 通过 / 拒绝、已通过后合并主线）；右侧审批详情（元信息 + 提交 → 评审 → 合并 步骤条）
    - **版本控制（git）**：左侧线性提交图谱 + log（`main`，`rN`）；中央提交详情（提交信息、作者、变更文件）与选中文件的新旧对比（左 rN-1 / 右 rN，图片 / 音频 / bbmodel / 文本预览）；右侧提交详情 + “查看此版本文件”；底部变更列表（点击切换对比文件）
  - “上传并提交”弹窗保留（文件选择、可编辑目标路径、按最新树判断 add / modify、浏览器内 sha256 并 PUT 上传、创建审批单）。
- 预览 MIME：对象下载接口统一 `application/octet-stream`，前端按扩展名构造 Blob（`mimeForPath`）+ `URL.createObjectURL` 预览图片 / 音频；文本文件拉取对象内容按行展示。
- 运行方式：`bun run dev:server` + `cd apps/app && bun run dev`（Vite 代理 `/api` → `http://localhost:3000`）；生产构建 `bun run build`（产物 `apps/app/dist`）。

## 3. 设计（怎么做）

- 样式：`apps/app/src/index.css` 定义 `--ide-*` token 与 `.ide-*` 类（标题栏 / 工具窗口 / 标签页 / 导航条 / 底部面板 / 状态栏 / 文件预览 / 审批 / 提交对比 / Search 弹层 / 登录页）。
- 页面：`src/pages/{login,orgs,org,repo}-page.tsx`。
- IDE 外壳与全局搜索：`src/components/app-shell.tsx`（标题栏 + 状态栏 + 双击 Shift / ⌘K 监听）、`src/components/ide/search-everywhere.tsx`（聚合搜索弹层）。
- 通用 IDE 外壳组件（共享）：`packages/ui/src/components/ide/`：`window-title-bar` / `side-stripe` / `tool-window` / `editor-tabs` / `status-bar` / `property-list` / `search-field`；IDE 主题 token 与样式在 `packages/ui/src/styles.css`，`apps/app/src/index.css` 只保留 Tailwind 入口。
- 复用的 shadcn 组件：Button / Badge / Tabs / Input / Textarea / ScrollArea / Tooltip / Dialog / DropdownMenu / Select / Card / Label；复用的 Magic UI 组件：BlurFade（组织页 / 登录页入场）、NumberTicker（组织统计）、BorderBeam（登录卡片）。
- 响应式：CSS 断点 1280 / 1120 / 960 / 760 逐级收缩侧栏宽度、隐藏标题栏次要项与右栏、切换搜索图标入口、图片预览自适应；窄屏不再出现文字换行 / 控件挤压。
- 仓库工作台：`src/components/repo/`：`file-preview.tsx`、`repo-file-tree.tsx`、`repo-git-log.tsx`、`repo-review-queue.tsx`、`repo-review-view.tsx`、`repo-commit-view.tsx`、`repo-files-view.tsx`、`repo-changes-panel.tsx`；`new-submission-dialog.tsx`、`bbmodel-preview.tsx` 保留。
- 共享包：shadcn/ui + Magic UI 组件放在 `packages/ui`（`src/components`、`src/lib/{utils,theme}`、`src/styles.css`），API 客户端放在 `packages/api-client`；`apps/app` 通过 `@allin-assets/ui` / `@allin-assets/api-client` 引用（业务库 `src/lib/{format,permissions}`）。
- 数据：TanStack Query 缓存键（`['org',org]`、`['repo',org,repo]`、`['tree',org,repo,rev]`、`['commits',org,repo]`、`['submissions',org,repo]`、`['submission',org,repo,id]`、`['diff',org,repo,from,to]`、`['members',org]`、`['repos',org]`、`['me']`）在页面、外壳与搜索之间共享。

## 4. 任务拆分

- [x] Tailwind v4 + shadcn CLI 初始化（`radix-nova` / preset `nova`）
- [x] 抽共享包：`packages/ui`（组件 + 主题）与 `packages/api-client`（类型化客户端）
- [x] shadcn 基础组件 + Magic UI 动效组件
- [x] API 客户端 / 格式化 / 权限 / 主题
- [x] IDEA 风格外壳（标题栏 / 状态栏）+ 主题 token（Islands 配色）
- [x] 组织总览 / 组织页（左侧工具窗口 + 中央列表）
- [x] 仓库工作台：文件树 + 预览（图片 / 音频 / bbmodel / 文本）+ 属性面板 + 变更面板
- [x] 提交与审批：队列 + 详情 + 评审 / 合并（含右栏步骤条）
- [x] 版本控制视图：线性提交图谱 + log + 提交详情 + 文件新旧对比
- [x] Search Everywhere：双击 Shift / ⌘K，聚合搜索 + 键盘操作 + 深链跳转
- [x] 上传并提交弹窗（保留原逻辑）
- [x] 真机验证（headless Chromium + CDP 截图 14 张 + 交互脚本：搜索回车跳转、上传弹窗开关）
- [x] 复用 shadcn / Magic UI 重构：通用 IDE 外壳组件抽到 `packages/ui`，替换自造按钮 / 徽标 / 输入等
- [x] 响应式修复（多视口溢出诊断脚本验证 1440→900 无横向溢出，标题栏不再挤压）
- [x] 文档同步：ARCHITECTURE、CHANGELOG、README、本规格

## 5. 验收标准

- `bun run typecheck` / `bun run lint` / `bun run format:check` / `bun run build`（apps/app）全绿；后端 `bun test` 通过（43 pass）。
- `/login` 可登录 / 注册；注册开关关闭时提示。
- 组织页 / 仓库页可创建并进入；标题栏与状态栏反映当前组织 / 仓库 / 主线修订 / 待审批数。
- 文件浏览：左侧文件树带 A/M/D 标记；图片 / 音频 / bbmodel / 文本预览正常；右侧属性与底部变更联动。
- 审批：待审批单可通过 / 拒绝；通过后可合并主线；合并后 tree / 修订 / 差异更新。
- 版本控制：有可读的提交图谱 + log；点击提交显示提交详情，底部变更列表切换文件进行新旧对比；“查看此版本文件”回到该修订文件浏览。
- 双击 Shift（或 ⌘K）打开 Search Everywhere，可搜索文件 / 修订 / 审批单 / 仓库 / 组织并回车跳转。
- 浏览器控制台无运行时错误（登录页未登录时 `/auth/me` 的 401 属预期）。

## 6. 风险 / 待定

- bbmodel 预览是简化等距渲染（忽略旋转 / 动画 / 逐面 UV 细节）。
- 预览用 blob URL，大文件占内存；后续可改 Range 流 / 预签名直链。
- 服务端静态托管 SPA（`/` 与 `/admin`）尚未接入，当前靠 Vite dev / preview。
- 未入库端到端自动化（本轮用 CDP 脚本人工验证）；后续可引入 Playwright。
- “main / 主线”只是把单线修订历史以 Git 风格呈现，**不引入分支 / 合并能力**（PRD 明确 MVP 不做分支）。
