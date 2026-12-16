# 功能规格：M7 用户端 Web（apps/app）

> 状态：开发中（待 wxys233 验收前端）　·　关联 PRD：FR-11、FR-13　·　分支：feature/m7-user-web

## 1. 背景与目标

第一期 M7：用 **shadcn/ui**（radix-nova，经 shadcn CLI 管理）+ Tailwind v4 + **Magic UI**（组件保留在 `packages/ui`）做用户端 Web SPA：登录 / 注册、组织与仓库、文件浏览与预览（图片 / bbmodel / 音频）、上传并提交审批单、审批（通过 / 拒绝 / 合并）、修订历史与差异。
界面经过重设计：整体参照 **JetBrains IntelliJ IDEA（New UI / Islands）** 的配色与桌面 App 布局，应用外壳为「图标导轨 + 唯一上下文侧栏 + 主内容区」——**全应用只保留一个侧栏 / 抽屉**：首页概览与仓库概览时侧栏展示「首页概览 / 仓库 / 数据」导航分区（仓库点击先进入仓库概览），进入仓库工作台后同一侧栏切换为资源管理器（目录 / 分类导航），不再为仓库工作台单独新建第二个侧栏；仓库文件视图采用**Windows 资源管理器风格**——中央素材区顶部视图切换与命令栏、Windows 风格地址栏（前进 / 后退 / 上级 / 刷新 / 面包屑）与搜索框、可排序的详细信息列表与大图标视图、右侧详细信息面板；保留 IDEA 的“灵魂功能”：**Search Everywhere（双击 Shift）** 与**版本控制视图（提交图谱 + log + 提交详情）**；支持从操作系统拖拽文件上传与手机端适配（手机端暂保留旧布局）。

## 2. 需求（要什么）

- 技术栈：React 19 + Vite + Tailwind v4 + shadcn/ui（组件在 `packages/ui`）+ Magic UI（`packages/ui` 保留导出）+ TanStack Query + TanStack Table（v9 `useTable`）+ react-hook-form + zod + lucide-react + sonner；路由 `react-router-dom`。
- 主题：自写轻量 ThemeProvider（`packages/ui/src/lib/theme.tsx`，**默认跟随系统**，支持浅色 / 深色 / 跟随系统三选，localStorage `allin-theme`，`dark` class 写 `<html>`）。颜色 token 对齐 IntelliJ Islands 主题（深色 `#1E1F22 / #2B2D30 / #2F3136`、强调色 `#3871E1`、选区 `#2A4371`；浅色 `#E9EAEE / #FFFFFF`、选区 `#D0DFFE`），定义于 `packages/ui/src/styles.css`（`--ide-*` 变量 + 覆写 shadcn 变量）。
- 应用外壳（AppShell）：
  - 顶部标题栏：品牌与组织面包屑（组织 / 仓库，可点击跳转）、Search Everywhere 触发按钮；主题切换与退出登录收进用户头像菜单（账号信息、浅色 / 深色 / 跟随系统、退出登录），不保留汉堡菜单、窗口控制按钮与全局状态栏。
  - 双击 **Shift**（≤450ms 两次）或 `⌘K` / `Ctrl+K` 唤起 **Search Everywhere**：弹层实时搜索当前仓库的文件（最新修订树）、修订（commits）、提交与审批、当前组织仓库、我加入的组织与常用操作（视图切换 / 主题）；`↑↓` 选择、`Enter` 执行、`Esc` 关闭；支持按空格分词匹配。
- 页面：
  - `/login`：IDE 扁平风格登录 / 注册 Tabs；注册受开关控制（`REGISTRATION_DISABLED` 时提示联系管理员）；登录后跳转 `/`。
  - `/`：**首页概览 home**（统计卡片：我的组织 / 当前组织仓库 / 累计修订 / 当前组织；我的组织列表；当前组织仓库卡片，点击仓库先进入仓库概览；创建组织弹窗）。
  - `/:org`：轻量入口，不展示独立组织页，直接定位到该组织第一个仓库概览（`/:org/:repo`）；组织没有仓库时回 `/`。旧地址 `/o/:org` 重定向到此入口。
  - `/:org/:repo`：**仓库概览**：最新修订、素材总数 / 组成（路径包计数）、待审批、文件锁、最近修订列表；主页面提供「进入仓库资源」按钮跳到 `/:org/:repo/assets`（侧栏点击仓库只到这里，不会直接打开工作台）。
  - `/:org/:repo/assets`：**仓库工作台（资源管理器 × 版本管理）**，支持 URL 深链参数 `view=files|review|git`、`dir`、`rev`、`file`、`commit`、`submission`（附在 `/assets` 之后）；旧地址 `/o/:org/r/:repo` 重定向到此并保留查询参数；带工作台查询参数的 `/:org/:repo?...` 也会转到 `/assets?...`。
    - 侧栏复用应用外壳的唯一上下文侧栏 / 抽屉：首页 / 仓库概览时显示「首页概览」导航 +「仓库」列表（当前组织）+「数据」（仓库 / 最新修订 / 累计修订 / 我的组织），点击仓库进入仓库概览；进入 `/assets` 后同一侧栏切换为资源管理器（目录 / 分类 Tabs + 目录树 / 分类计数），不再创建独立仓库侧栏。展开 / 收起由 Logo（悬停切换图标 / 点击）与侧栏导轨空白区点击（折叠 / 展开）触发；拖拽导轨边缘 / 侧栏右缘缩放，宽度在 `localStorage` 持久化；Ctrl/⌘+B 快捷切换；**点击侧栏内容区不收起侧栏**（不是通过点抽屉内容来展开 / 缩放）。
    - 顶部：视图 Tabs（文件 / 提交与审批 / 版本控制）+ 命令栏（修订选择 / 排序 / 查看 / 文件锁 / 面板折叠 / 上传）。
    - **文件浏览（files，Windows 资源管理器风格）**：目录 / 分类导航复用外壳唯一侧栏（目录树带更改圆点 / 锁定标记，分类汇总计数）；主区顶部为 Windows 风格地址栏（后退 / 前进 / 上级 / 刷新 / 面包屑）与搜索框（当前目录子树递归过滤）；文件列表支持详细信息视图（名称 / 修改日期 / 类型 / 大小，可点击列头排序）与大图标视图，可切换排序依据 / 方向 / 视图；右侧详细信息面板（图片 / 音频 / bbmodel / 文本预览 + 属性：类型 / 大小 / 修改日期 / 修订 / sha256 / 状态 / 下载 / 复制路径）；双击文件打开全屏查看器；移动端切换为卡片网格 + 全屏查看器。
    - **提交与审批（review）**：审批队列（待处理筛选、状态 chip）；审批详情（描述、变更列表、评审记录、评审意见 + 通过 / 拒绝、已通过后合并主线）；步骤条（提交 → 评审 → 合并）；移动端改为列表 → 详情两级页面（带返回按钮）。
    - **版本控制（git）**：线性提交图谱 + log（`main`，`rN`）；提交详情（通过 `GET /commits/:rev` 获取，提交信息、作者、变更文件）与选中文件的新旧对比（左 rN-1 / 右 rN，图片 / 音频 / bbmodel / 文本预览）；“查看此版本文件”跳回该修订文件浏览；移动端同样为列表 → 详情两级页面。
    - **文件锁弹窗**：命令栏入口；列出有效锁、按路径加锁（默认填入选中文件）、解锁（持锁人或 `lock.force`）——对应 `GET/POST/DELETE /locks`。
  - 拖拽上传与对象协商：从操作系统文件管理器把文件拖入仓库工作台，自动打开「上传并提交」弹窗并预填文件；弹窗内也可选择 / 拖入文件，提交时在浏览器内计算 sha256，先经 `POST /objects/batch` 协商（已存在对象跳过上传，新对象做配额预检后逐个 `PUT`），再创建审批单。
  - 用户菜单「访问令牌」弹窗：CLI 个人访问令牌列表、创建（明文仅显示一次、可复制）与撤销——对应 `GET/POST/DELETE /auth/tokens`。
- 预览 MIME：对象下载接口统一 `application/octet-stream`，前端按扩展名构造 Blob（`mimeForPath`）+ `URL.createObjectURL` 预览图片 / 音频；文本文件拉取对象内容按行展示。
- 移动端适配：≤820px 使用 `use-media-query` 切换单列布局——隐藏目录树与详细信息面板（改用全屏查看器）；标题栏收紧为品牌 / 搜索 / 用户菜单；`/`、`/:org/:repo` 与 `/:org/:repo/assets` 在 390×844 下无横向溢出（手机端暂时保留旧外壳 / 旧仓库布局）。
- 运行方式：`bun run dev:server` + `cd apps/app && bun run dev`（Vite 代理 `/api` → `http://localhost:3000`）；生产构建 `bun run build`（产物 `apps/app/dist`）。

## 3. 设计（怎么做）

- 样式：`packages/ui/src/styles.css` 定义 `--ide-*` token 与 `.ide-*` / `.win-*` 类（标题栏 / 工具窗口 / 视图 Tabs / Windows 地址栏 / 导航窗格 / 文件列表 / 详细信息 / 浮层侧边栏 / 文件预览 / 审批 / 提交对比 / 移动端查看器 / Search 弹层 / 登录页）；`apps/app/src/index.css` 只保留 Tailwind 入口。
- 页面：`src/pages/{login,home,repo-overview,repo}-page.tsx` 与 `src/pages/route-redirects.tsx`（不再有独立组织页；首页概览与仓库概览复用 `.ov-*` 样式）。
- 应用外壳与全局搜索：`src/components/app-shell.tsx`（桌面 / Web：图标导轨（仅 Logo 作为展开 / 收起开关：悬停切换图标、点击切换；点击导轨空白区也可展开 / 收起，**侧栏内容区点击不收起**，无独立展开收起按钮；侧栏右缘 / 导轨边缘拖拽缩放，宽度持久化 `allin:sidebar-width`）+ 唯一上下文侧栏 / 抽屉（首页与仓库概览：首页概览 / 仓库 / 数据分区，仓库跳转到仓库概览；`/:org/:repo/assets`：复用 `components/repo/repo-explorer-sidebar.tsx` 的目录 / 分类资源管理器）+ 底部组织 / 账号弹层（组织信息与成员数、概览 / 成员管理、「切换组织」二级菜单、访问令牌、退出登录；不展示组织页，不默认罗列全部组织）+ 双击 Shift / ⌘K / ⌘B / Ctrl+B 监听；手机端暂保留旧标题栏外壳）、`src/components/ide/search-everywhere.tsx`（聚合搜索弹层，深链跳转使用 `/:org/:repo/assets`，仓库结果进仓库概览）、`src/lib/use-media-query.ts`（响应式断点）。
- 通用 IDE 外壳组件（共享）：`packages/ui/src/components/ide/`：`window-title-bar` / `tool-window` / `status-bar` / `property-list` / `search-field`；IDE 主题 token 与样式在 `packages/ui/src/styles.css`。
- 复用的 shadcn 组件：Button / Badge / Tabs / Input / Textarea / ScrollArea / Tooltip / Dialog / DropdownMenu / Select / Card / Label；复用的 Magic UI 组件：BlurFade（首页概览 / 仓库概览 / 登录页入场）、NumberTicker（概览统计）、BorderBeam（登录卡片）。
- 响应式：CSS 断点 1280 / 1120 / 960 / 820 / 760 逐级收缩侧栏宽度、隐藏标题栏次要项、切换搜索图标入口、图片预览自适应缩放；≤820px 走移动端布局（全屏文件查看器 + 列表 → 详情两级导航），窄屏不再出现文字换行 / 控件挤压。
- 仓库工作台：`src/components/repo/`：`repo-explorer-sidebar.tsx`（复用外壳唯一侧栏的目录 / 分类资源管理器）、`workspace-tree.tsx`、`repo-workspace.tsx`、`repo-files-view.tsx`（缩略图 / 图标 / 列表）、`file-preview.tsx`、`bbmodel-preview.tsx`、`file-type-icon.tsx`、`repo-commit-view.tsx`、`repo-review-view.tsx`、`repo-review-queue.tsx`、`repo-changes-panel.tsx`、`locks-dialog.tsx`；`src/lib/repo-explorer.ts`（分类 / 路径辅助）；`new-submission-dialog.tsx`；组织成员弹窗 `members-dialog.tsx`、令牌弹窗 `token-dialog.tsx`。
- 共享包：shadcn/ui + Magic UI 组件放在 `packages/ui`（`src/components`、`src/lib/{utils,theme}`、`src/styles.css`），API 客户端放在 `packages/api-client`；`apps/app` 通过 `@allin-assets/ui` / `@allin-assets/api-client` 引用（业务库 `src/lib/{format,permissions}`）。
- 数据：TanStack Query 缓存键（`['org',org]`、`['repo',org,repo]`、`['tree',org,repo,rev]`、`['commits',org,repo]`、`['commit',org,repo,rev]`、`['submissions',org,repo]`、`['submission',org,repo,id]`、`['diff',org,repo,from,to]`、`['members',org]`、`['repos',org]`、`['locks',org,repo]`、`['tokens']`、`['me']`）在页面、外壳与搜索之间共享；`packages/api-client` 已覆盖用户端全部可用接口（成员 / 令牌 / 锁 / 修订详情 / 对象批量协商；管理员接口属于 M8）。

## 4. 任务拆分

- [x] Tailwind v4 + shadcn CLI 初始化（`radix-nova` / preset `nova`）
- [x] 抽共享包：`packages/ui`（组件 + 主题）与 `packages/api-client`（类型化客户端）
- [x] shadcn 基础组件 + Magic UI 动效组件
- [x] API 客户端 / 格式化 / 权限 / 主题
- [x] IDEA 风格外壳（标题栏 / 状态栏）+ 主题 token（Islands 配色）
- [x] 首页概览 home（统计卡片 + 我的组织 + 当前组织仓库；原独立组织页已移除，仓库入口统一为 `/:org/:repo`）与仓库页（不再单独创建仓库侧栏；仓库概览 `/:org/:repo` + 工作台 `/:org/:repo/assets`）
- [x] 仓库工作台：文件树 + 预览（图片 / 音频 / bbmodel / 文本）+ 属性面板 + 变更面板
- [x] 提交与审批：队列 + 详情 + 评审 / 合并（含右栏步骤条）
- [x] 版本控制视图：线性提交图谱 + log + 提交详情 + 文件新旧对比
- [x] Search Everywhere：双击 Shift / ⌘K，聚合搜索 + 键盘操作 + 深链跳转
- [x] 上传并提交弹窗（保留原逻辑）
- [x] 真机验证（headless Chromium + CDP 截图 14 张 + 交互脚本：搜索回车跳转、上传弹窗开关）
- [x] 复用 shadcn / Magic UI 重构：通用 IDE 外壳组件抽到 `packages/ui`，替换自造按钮 / 徽标 / 输入等
- [x] 响应式修复（多视口溢出诊断脚本验证 1440→900 无横向溢出，标题栏不再挤压）
- [x] 文档同步：ARCHITECTURE、CHANGELOG、README、本规格
- [x] 资源管理器式重构：视图 Tabs + 命令栏 + 地址栏面包屑 + 目录树 + 文件网格 + 右侧详细信息；移动端全屏查看器与两级详情；拖拽文件上传
- [x] 精简外壳：去掉汉堡菜单 / 窗口控制 / 全局状态栏，主题与退出登录收进用户头像菜单
- [x] 浏览器工具逐项点测（桌面 1440×900 + 移动 390×844）：登录 / 视图切换 / 目录与文件选择 / 复制路径 / 搜索跳转 / 面板折叠 / 审批通过合并 / 退出登录 / 拖拽上传 / 移动端查看器
- [x] 桌面 / Web 统一工作台（资源管理器 × 版本管理）：目录 / 分类导航、缩略图 / 图标 / 列表、预览 / 版本 / 审批详情、底部变更 / 历史 / 审批抽屉、修订选择 / 历史只读提示 / 提交详情与审批弹窗；手机端暂保留旧布局待单独设计
- [x] 应用外壳框架重构：图标导轨 + 唯一上下文侧栏 + 底部组织 / 账号弹层（成员数、概览 / 成员管理、切换组织二级菜单、访问令牌、退出登录）；手机端暂保留旧外壳
- [x] 应用外壳交互细化：移除所有独立展开 / 收起按钮，仅 Logo（悬停切换图标 / 点击切换）与导轨空白区点击（折叠 / 展开）；拖拽导轨 / 侧栏边缘缩放并持久化宽度；⌘B / Ctrl+B 快捷切换；侧栏内容区点击不收起；组织切换收进底部弹层二级菜单
- [x] Windows 资源管理器风格文件视图：目录 / 分类导航（复用外壳唯一侧栏）、导航按钮与地址栏面包屑、递归搜索、列排序、缩略图 / 图标 / 列表视图、双击查看器
- [x] 单一上下文侧栏 / 抽屉：首页 / 仓库概览显示「首页概览 / 仓库 / 数据」分区，仓库点击先进入仓库概览；工作台 `/assets` 复用资源管理器（目录 / 分类），不再单独创建侧栏；URL 统一为 `/:org/:repo`（仓库概览）与 `/:org/:repo/assets`（仓库工作台），旧 `/o/...` 自动重定向并保留查询参数
- [x] 补齐后端接口对接：组织成员管理、CLI 访问令牌、文件锁、单修订详情、对象批量协商；浏览器实测锁 / 令牌 / 成员 / 提交详情 / 批量协商

## 5. 验收标准

- `bun run typecheck` / `bun run lint` / `bun run format:check` / `bun run build`（apps/app）全绿；后端 `bun test` 通过（43 pass）。
- `/login` 可登录 / 注册；注册开关关闭时提示。
- 首页 `/` 为概览 home（统计卡片、我的组织、当前组织仓库）；侧栏点击仓库进入仓库概览 `/:org/:repo`（不直接进入工作台），主页面「进入仓库资源」跳转 `/:org/:repo/assets`；`/:org` 定位首个仓库概览；`/o/:org`、`/o/:org/r/:repo` 与带工作台查询参数的 `/:org/:repo?...` 兼容重定向并保留查询参数；标题栏面包屑反映当前组织 / 仓库；用户菜单内可切换主题与退出登录（退出后跳转 `/login`），无汉堡菜单 / 窗口控制 / 全局状态栏。
- 文件浏览：导航窗格带 A/M/D 标记与更改圆点；Windows 风格地址栏可后退 / 前进 / 上级 / 刷新 / 面包屑；列头排序与详细信息 / 大图标切换生效；搜索递归过滤当前子树；图片 / 音频 / bbmodel / 文本预览正常；右侧详细信息与底部状态栏联动；移动端为全屏查看器；从系统拖拽文件可打开上传弹窗并预填。
- 仓库侧栏与概览：首页 / 仓库概览的侧栏展示「首页概览 / 仓库 / 数据」分区（仓库数 / 最新修订 / 累计修订 / 我的组织），点击仓库先进入仓库概览；`/:org/:repo/assets` 复用外壳唯一上下文侧栏显示资源管理器（目录 / 分类 Tabs、目录树 / 分类计数），主内容区不再出现第二个侧栏。
- 后端接口：成员管理、访问令牌、文件锁、单修订详情、对象批量协商在用户端均有入口并可用；`bun run typecheck/lint/format:check/build` 与 `bun test` 全绿。
- 审批：待审批单可通过 / 拒绝；通过后可合并主线；合并后 tree / 修订 / 差异更新。
- 版本控制：有可读的提交图谱 + log；点击提交显示提交详情，底部变更列表切换文件进行新旧对比；“查看此版本文件”回到该修订文件浏览。
- 双击 Shift（或 ⌘K）打开 Search Everywhere，可搜索文件 / 修订 / 审批单 / 仓库 / 组织并回车跳转；仓库结果进入仓库概览，文件 / 修订 / 审批深链进入 `/:org/:repo/assets?...`。
- 应用外壳：桌面 / Web 显示图标导轨 + 唯一上下文侧栏（首页 / 仓库概览的「首页概览 / 仓库 / 数据」分区与仓库概览选中态；工作台资源管理器目录 / 分类）+ 底部组织 / 账号入口（弹层信息、概览 / 成员管理、「切换组织」二级菜单、访问令牌、退出登录；无组织页）；无独立展开 / 收起按钮，仅 Logo 悬停切换图标 / 点击切换、点击导轨空白区切换（**侧栏内容区点击不收起**）；拖拽导轨 / 侧栏边缘缩放、⌘B / Ctrl+B 快捷键正常；手机端保留旧外壳。
- 桌面 / Web 仓库工作台（`/:org/:repo/assets`）：外壳侧栏目录 / 分类、缩略图 / 图标 / 列表视图、搜索 / 排序、右侧预览 / 版本 / 审批详情（含放大预览）、底部变更 / 历史 / 审批抽屉、修订切换与历史只读提示、提交详情对比与审批弹窗均正常；1440 / 1280 / 1024 / 960 无横向溢出。
- 手机端（390×844）：`/`、`/:org/:repo`、`/:org/:repo/assets` 单列布局无横向溢出，文件查看器 / 审批详情 / 提交详情可进入并返回，上传弹窗可开关。
- 浏览器控制台无运行时错误（登录页未登录时 `/auth/me` 的 401 属预期）。

## 6. 风险 / 待定

- bbmodel 预览是简化等距渲染（忽略旋转 / 动画 / 逐面 UV 细节）。
- 预览用 blob URL，大文件占内存；后续可改 Range 流 / 预签名直链。
- 服务端静态托管 SPA（`/` 与 `/admin`）尚未接入，当前靠 Vite dev / preview。
- 未入库端到端自动化（本轮用 CDP 脚本人工验证）；后续可引入 Playwright。
- “main / 主线”只是把单线修订历史以 Git 风格呈现，**不引入分支 / 合并能力**（PRD 明确 MVP 不做分支）。
