# 功能规格：M7 用户端 Web（apps/app）

> 状态：开发中（待 wxys233 验收前端）　·　关联 PRD：FR-11、FR-13　·　分支：feature/m7-user-web

## 1. 背景与目标

第一期 M7：用 **shadcn/ui**（radix-nova，经 shadcn CLI 管理）+ Tailwind v4 + **Magic UI**（组件保留在 `packages/ui`）做用户端 Web SPA：登录 / 注册、组织与仓库、文件浏览与预览（图片 / bbmodel / 音频）、上传并提交审批单、审批（通过 / 拒绝 / 合并）、修订历史与差异。
界面经过重设计：整体参照 **JetBrains IntelliJ IDEA（New UI / Islands）** 的配色与桌面 App 布局，应用外壳为「图标导轨 + 唯一上下文侧栏 + 主内容区」——**全应用只有一个侧栏位置，但按页面切换独立内容**：根路径默认进入 GitHub 组织页层级的组织首页 `/:org`（组织头部 + 概览 / 仓库 / 成员 / 设置标签页 + 热门仓库 / 仓库列表 + 组织信息 / 成员侧栏；首页 / 组织首页侧栏为 GitHub 抽屉层级：主导航「首页 / 全部仓库 / 提交与审批 / 版本控制」、快捷项「搜索 / 访问令牌 / 进入工作台」与可搜索的常用仓库列表，组织设置直接在组织页「设置」标签内完成，不跳转 `/settings`）；仓库页（`/:org/:repo`）顶部为「组织 / 仓库」面包屑且仓库名可下拉切换当前组织下的仓库，侧栏为独立的仓库导航侧栏（素材库 / 概览 / 修订记录）与头部操作按钮（进入仓库资源 / 素材网格 / 更多菜单），仓库工作台复用资源管理器（目录 / 分类），设置页为个人 / 产品分组设置导航（不再含组织设置）；侧栏抽屉顶部统一为标题 + 右侧按钮（中间留白），下方为导航路由，不再为仓库工作台单独新建第二个侧栏；仓库文件视图采用**Windows 资源管理器风格**——中央素材区顶部视图切换与命令栏、Windows 风格地址栏（前进 / 后退 / 上级 / 刷新 / 面包屑）与搜索框、可排序的详细信息列表与大图标视图、右侧详细信息面板；保留 IDEA 的“灵魂功能”：**Search Everywhere（双击 Shift，分类标签）** 与**版本控制视图（提交图谱 + log + 提交详情）**；支持设置页面、从操作系统拖拽文件上传与手机端适配（手机端暂保留旧布局）。

## 2. 需求（要什么）

- 技术栈：React 19 + Vite + Tailwind v4 + shadcn/ui（组件在 `packages/ui`）+ Magic UI（`packages/ui` 保留导出）+ TanStack Query + TanStack Table（v9 `useTable`）+ react-hook-form + zod + lucide-react + sonner；路由 `react-router-dom`。
- 主题：自写轻量 ThemeProvider（`packages/ui/src/lib/theme.tsx`，**默认跟随系统**，支持浅色 / 深色 / 跟随系统三选，localStorage `allin-theme`，`dark` class 写 `<html>`）。颜色 token 对齐 IntelliJ Islands 主题（深色 `#1E1F22 / #2B2D30 / #2F3136`、强调色 `#3871E1`、选区 `#2A4371`；浅色 `#E9EAEE / #FFFFFF`、选区 `#D0DFFE`），定义于 `packages/ui/src/styles.css`（`--ide-*` 变量 + 覆写 shadcn 变量）。
- 应用外壳（AppShell）：
  - 顶部标题栏：品牌与组织面包屑（组织 / 仓库，可点击跳转）、Search Everywhere 触发按钮；主题切换与退出登录收进用户头像菜单（账号信息、浅色 / 深色 / 跟随系统、退出登录），不保留汉堡菜单、窗口控制按钮与全局状态栏。
  - 双击 **Shift**（≤450ms 两次）或 `⌘K` / `Ctrl+K` 唤起 **Search Everywhere**：弹层实时搜索当前仓库的文件（最新修订树）、修订（commits）、提交与审批、当前组织仓库、我加入的组织与常用操作（视图切换 / 主题）；支持分类标签（全部 / 文件 / 修订 / 审批 / 仓库与组织 / 操作）与按空格分词匹配，`↑↓` 选择、`Enter` 执行、`Esc` 关闭；搜索打开时导轨搜索图标显示选中态。
- 页面：
  - `/login`：IDE 扁平风格登录 / 注册 Tabs；注册受开关控制（`REGISTRATION_DISABLED` 时提示联系管理员）；登录后跳转 `/`。
  - `/`：根入口；已加入组织时默认重定向到首个组织首页 `/:org`（不再展示旧「概览 / 仓库 / 数据」三视图 home）；没有组织时展示创建组织入口与弹窗。
  - `/:org`：**组织首页（默认落地页，GitHub 组织页层级）**：顶部组织头像 / 组织名称 / 角色与成员数 + 右侧「组织设置」（页内切换）；内容区标签页「概览 / 仓库 / 成员 / 设置」（`?tab=repositories|people|settings`，概览默认）；概览展示热门仓库卡片与可搜索仓库列表（点击进入 `/:org/:repo`），仓库标签为完整仓库列表，成员标签展示成员与成员管理弹窗；右侧栏展示组织信息（角色 / 成员数 / 单对象上限 / 存储容量上限）、成员头像与管理入口、快速入口；「设置」标签在组织页内展示一般情况 / 配额与用量 / 成员与权限 / 使用与限制 / 访问令牌（含成员管理、访问令牌弹窗），不跳转到 `/settings`；旧地址 `/o/:org` 重定向到此页。
  - `/:org/:repo`：**仓库页面（素材库优先）**，默认展示仓库内容，顶部为「组织 / 仓库」面包屑（组织名返回组织首页，仓库名下拉可直接切换当前组织下其他仓库并带当前项标记与 slug）；主区标签页为「素材库 / 概览 / 修订记录」（`?tab=overview|revisions`，默认素材库），标签与侧栏导航同步高亮并保持 `?layout=compact`：
    - 素材库：工具栏说明 + 搜索素材 + 分类 chips（全部 / 模型 / 图片 / 音频 / 文本），卡片网格（预览 / 类型图标、文件名、路径、描述、分类 / 锁定 / 修订标签、打开按钮与进入仓库资源链接）；`?layout=compact` 切换紧凑列表；支持搜索 / 分类过滤、空状态与超过 24 项提示。
    - 概览：最新修订 / 素材总数 / 待审批 / 文件锁统计卡、素材组成面板、最近修订面板与「仓库资源」CTA；修订记录：线性修订列表（最新标记）与「在版本控制中查看」。
    - 主区顶部保留「进入仓库资源」Shimmer 按钮跳转 `/:org/:repo/assets`；侧栏头部提供进入仓库资源（+）、素材网格与更多菜单（素材库 / 概览 / 修订记录 / 紧凑视图开关）；旧地址与带工作台查询参数的仓库地址仍自动重定向到 `/assets?...`。
  - `/:org/:repo/assets`：**仓库工作台（资源管理器 × 版本管理）**，支持 URL 深链参数 `view=files|review|git`、`dir`、`rev`、`file`、`commit`、`submission`（附在 `/assets` 之后）；旧地址 `/o/:org/r/:repo` 重定向到此并保留查询参数；带工作台查询参数的 `/:org/:repo?...` 也会转到 `/assets?...`。
    - 侧栏位置全局唯一、内容按页面独立：首页 / 组织首页侧栏按 GitHub 抽屉层级组织——主导航「首页 / 全部仓库 / 提交与审批 / 版本控制」、分隔后快捷项「搜索（⌘K）/ 访问令牌 / 进入工作台」、分隔后「常用仓库」（标题 + 搜索筛选、跨已加入组织列出 `组织/仓库`、查看全部仓库）；仓库页面侧栏为同级导航「素材库 / 概览 / 修订记录」+ 当前仓库信息卡，头部操作按钮为进入仓库资源（+）/ 素材网格 / 更多菜单（素材库、概览、修订记录、紧凑视图开关）；`/assets` 切换为资源管理器（目录 / 分类 Tabs + 目录树 / 分类计数）；设置页显示设置搜索与分组导航。侧栏抽屉顶部统一为标题（组织首页为组织名 / 首页 / 仓库概览 / 资源管理器 / 设置）+ 右侧按钮（仓库页为操作组，组织页为组织设置入口并切到页内设置标签，设置页为返回组织首页），中间留白，下方为导航路由；导轨空白区 hover 光标为 pointer（与 Logo 一致）。展开 / 收起由 Logo（悬停切换图标 / 点击）与导轨空白区点击触发；拖拽导轨边缘 / 侧栏右缘缩放，宽度在 `localStorage` 持久化；Ctrl/⌘+B 快捷切换；**点击侧栏内容区不收起侧栏**。
    - 顶部：视图 Tabs（文件 / 提交与审批 / 版本控制）+ 命令栏（修订选择 / 排序 / 查看 / 文件锁 / 面板折叠 / 上传）。
    - **文件浏览（files，Windows 资源管理器风格）**：目录 / 分类导航复用外壳唯一侧栏（目录树带更改圆点 / 锁定标记，分类汇总计数）；主区顶部为 Windows 风格地址栏（后退 / 前进 / 上级 / 刷新 / 面包屑）与搜索框（当前目录子树递归过滤）；文件列表支持详细信息视图（名称 / 修改日期 / 类型 / 大小，可点击列头排序）与大图标视图，可切换排序依据 / 方向 / 视图；右侧详细信息面板（图片 / 音频 / bbmodel / 文本预览 + 属性：类型 / 大小 / 修改日期 / 修订 / sha256 / 状态 / 下载 / 复制路径）；双击文件打开全屏查看器；移动端切换为卡片网格 + 全屏查看器。
    - **提交与审批（review）**：审批队列（待处理筛选、状态 chip）；审批详情（描述、变更列表、评审记录、评审意见 + 通过 / 拒绝、已通过后合并主线）；步骤条（提交 → 评审 → 合并）；移动端改为列表 → 详情两级页面（带返回按钮）。
    - **版本控制（git）**：线性提交图谱 + log（`main`，`rN`）；提交详情（通过 `GET /commits/:rev` 获取，提交信息、作者、变更文件）与选中文件的新旧对比（左 rN-1 / 右 rN，图片 / 音频 / bbmodel / 文本预览）；“查看此版本文件”跳回该修订文件浏览；移动端同样为列表 → 详情两级页面。
    - **文件锁弹窗**：命令栏入口；列出有效锁、按路径加锁（默认填入选中文件）、解锁（持锁人或 `lock.force`）——对应 `GET/POST/DELETE /locks`。
  - 拖拽上传与对象协商：从操作系统文件管理器把文件拖入仓库工作台，自动打开「上传并提交」弹窗并预填文件；弹窗内也可选择 / 拖入文件，提交时在浏览器内计算 sha256，先经 `POST /objects/batch` 协商（已存在对象跳过上传，新对象做配额预检后逐个 `PUT`），再创建审批单。
  - 用户菜单「访问令牌」弹窗：CLI 个人访问令牌列表、创建（明文仅显示一次、可复制）与撤销——对应 `GET/POST/DELETE /auth/tokens`。
  - `/settings` 与 `/settings/:section`：个人与产品设置页（组织设置已迁移到组织首页内）——设置侧栏含「设置」标题 + 右侧返回组织首页按钮、设置搜索框（`/` 聚焦并实时过滤设置项）以及个人 / 产品分组路由；主区顶部「设置」栏，落地页显示用户名称 +「个人偏好和设置」与个人 / 产品设置卡片行。分页包含：偏好设置（浅色 / 深色 / 跟随系统）、键盘快捷键、通知、连接（访问令牌）、我的分析；产品资产浏览、提交与审批、版本控制、文件锁、Search Everywhere、CLI 与接口；访问令牌弹窗复用。旧组织设置地址 `/settings/org-general|org-members|org-quota|org-tokens|org-limits` 自动跳到组织首页 `?tab=settings`。
- 预览 MIME：对象下载接口统一 `application/octet-stream`，前端按扩展名构造 Blob（`mimeForPath`）+ `URL.createObjectURL` 预览图片 / 音频；文本文件拉取对象内容按行展示。
- 移动端适配：≤820px 使用 `use-media-query` 切换单列布局——隐藏目录树与详细信息面板（改用全屏查看器）；标题栏收紧为品牌 / 搜索 / 用户菜单；`/`、`/:org`、`/:org/:repo`、`/:org/:repo/assets` 与 `/settings` 在 390×844 下无横向溢出（手机端暂时保留旧外壳 / 旧仓库布局）。
- 运行方式：`bun run dev:server` + `cd apps/app && bun run dev`（Vite 代理 `/api` → `http://localhost:3000`）；生产构建 `bun run build`（产物 `apps/app/dist`）。

## 3. 设计（怎么做）

- 样式：`packages/ui/src/styles.css` 定义 `--ide-*` token 与 `.ide-*` / `.win-*` 类（标题栏 / 工具窗口 / 视图 Tabs / Windows 地址栏 / 导航窗格 / 文件列表 / 详细信息 / 浮层侧边栏 / 文件预览 / 审批 / 提交对比 / 移动端查看器 / Search 弹层 / 登录页）；`apps/app/src/index.css` 只保留 Tailwind 入口。
- 页面：`src/pages/{login,home,org-home,repo-overview,repo,settings}-page.tsx` 与 `src/pages/route-redirects.tsx`（`home-page.tsx` 为根入口重定向 / 无组织时创建组织；`org-home-page.tsx` 为 GitHub 组织页风格组织首页；仓库概览与仓库页复用 `.ov-*` / `.rp-*` 样式，组织首页使用 `.gh-org-*` 样式，设置页使用 `.set-*` 样式，设置项元数据在 `src/lib/settings-sections.ts`）。
- 应用外壳与全局搜索：`src/components/app-shell.tsx`（桌面 / Web：图标导轨（Logo 展开 / 收起，悬停切换图标；导轨空白区 hover pointer 与 Logo 一致、点击切换；无独立展开收起按钮；侧栏内容区点击不收起；侧栏右缘 / 导轨边缘拖拽缩放，宽度持久化 `allin:sidebar-width`；导轨含概览 / 仓库概览 / 搜索 / 主题 / 设置，按当前页面切换 active 选中态，搜索打开时搜索图标选中）+ 唯一侧栏位置按页面切换内容（首页 / 组织首页抽屉：`components/home-drawer.tsx` GitHub 抽屉式内容（主导航 / 快捷项 / 常用仓库），标题为当前组织名 + 组织设置（页内标签）；仓库页面侧栏：`components/repo/repo-overview-sidebar.tsx` 素材库 / 概览 / 修订记录 + 头部操作组与更多菜单；资源管理器：`components/repo/repo-explorer-sidebar.tsx`；设置侧栏：`components/settings/settings-sidebar.tsx` 个人 / 产品分组），侧栏头部统一为标题 + 右侧按钮（仓库页为操作按钮组，组织页 / 工作台为组织设置页内入口，设置页为返回组织首页），中间留白；底部组织 / 账号弹层（组织信息与成员数、组织首页 / 成员管理、「切换组织」二级菜单、访问令牌、退出登录；不默认罗列全部组织）；⌘B / Ctrl+B 监听；手机端暂保留旧标题栏外壳）、`src/components/ide/search-everywhere.tsx`（聚合搜索弹层，分类标签 + 深链跳转）、`src/components/repo/repo-breadcrumb.tsx`（仓库页顶部组织 / 仓库面包屑与仓库切换下拉）、`src/components/home-drawer.tsx`（首页 / 组织首页抽屉：主导航、快捷项与跨组织常用仓库搜索）、`src/lib/use-media-query.ts`（响应式断点）。
- 通用 IDE 外壳组件（共享）：`packages/ui/src/components/ide/`：`window-title-bar` / `tool-window` / `status-bar` / `property-list` / `search-field`；IDE 主题 token 与样式在 `packages/ui/src/styles.css`。
- 复用的 shadcn 组件：Button / Badge / Tabs / Input / Textarea / ScrollArea / Tooltip / Dialog / DropdownMenu / Select / Card / Label；复用的 Magic UI 组件：BlurFade / NumberTicker / BorderBeam / MagicCard / DotPattern / ShimmerButton / AnimatedGradientText（具体用法见下）。
- 动效与 Magic UI：BlurFade（组织首页 / 仓库概览 / 设置页分区与设置侧栏分组入场）、NumberTicker（仓库概览统计数字滚动）、MagicCard（首页 / 仓库概览统计卡与设置卡片指针跟随描边 / 高亮）、DotPattern（首页 / 仓库概览 / 设置页头部 glow 点阵背景）、AnimatedGradientText（页面标题渐变动画）、BorderBeam（登录卡片、首页首个仓库卡片与仓库概览「仓库资源」面板）、ShimmerButton（首页「创建组织」与仓库概览「进入仓库资源」主按钮）；CSS 过渡 / 动画覆盖侧栏滑入、路由视图入场、搜索弹层弹出、导航与卡片悬停反馈，并在 `prefers-reduced-motion: reduce` 下关闭。
- 响应式：CSS 断点 1280 / 1120 / 960 / 820 / 760 逐级收缩侧栏宽度、隐藏标题栏次要项、切换搜索图标入口、图片预览自适应缩放；≤820px 走移动端布局（全屏文件查看器 + 列表 → 详情两级导航），窄屏不再出现文字换行 / 控件挤压。
- 设置页：`src/pages/settings-page.tsx`（个人 / 产品设置与详情，复用 `token-dialog.tsx`）、`src/components/settings/settings-sidebar.tsx`（设置搜索与个人 / 产品分组路由）、`src/lib/settings-sections.ts`（设置项注册）；样式 `.set-*` 位于 `packages/ui/src/styles.css`；组织设置在 `org-home-page.tsx` 的 `?tab=settings` 页内内容中。
- 仓库工作台：`src/components/repo/`：`repo-explorer-sidebar.tsx`（复用外壳唯一侧栏的目录 / 分类资源管理器）、`repo-overview-sidebar.tsx`（仓库页面侧栏：素材库 / 概览 / 修订记录同级导航）、`repo-breadcrumb.tsx`（组织 / 仓库面包屑与仓库切换下拉）、`workspace-tree.tsx`、`repo-workspace.tsx`、`repo-files-view.tsx`（缩略图 / 图标 / 列表）、`file-preview.tsx`、`bbmodel-preview.tsx`、`file-type-icon.tsx`、`repo-commit-view.tsx`、`repo-review-view.tsx`、`repo-review-queue.tsx`、`repo-changes-panel.tsx`、`locks-dialog.tsx`；`src/lib/repo-explorer.ts`（分类 / 路径辅助）；`new-submission-dialog.tsx`；组织成员弹窗 `members-dialog.tsx`、令牌弹窗 `token-dialog.tsx`。
- 共享包：shadcn/ui + Magic UI 组件放在 `packages/ui`（`src/components`、`src/lib/{utils,theme}`、`src/styles.css`），API 客户端放在 `packages/api-client`；`apps/app` 通过 `@allin-assets/ui` / `@allin-assets/api-client` 引用（业务库 `src/lib/{format,permissions}`）。
- 数据：TanStack Query 缓存键（`['org',org]`、`['repo',org,repo]`、`['tree',org,repo,rev]`、`['commits',org,repo]`、`['commit',org,repo,rev]`、`['submissions',org,repo]`、`['submission',org,repo,id]`、`['diff',org,repo,from,to]`、`['members',org]`、`['repos',org]`、`['locks',org,repo]`、`['tokens']`、`['me']`）在页面、外壳与搜索之间共享；`packages/api-client` 已覆盖用户端全部可用接口（成员 / 令牌 / 锁 / 修订详情 / 对象批量协商；管理员接口属于 M8）。

## 4. 任务拆分

- [x] Tailwind v4 + shadcn CLI 初始化（`radix-nova` / preset `nova`）
- [x] 抽共享包：`packages/ui`（组件 + 主题）与 `packages/api-client`（类型化客户端）
- [x] shadcn 基础组件 + Magic UI 动效组件
- [x] API 客户端 / 格式化 / 权限 / 主题
- [x] IDEA 风格外壳（标题栏 / 状态栏）+ 主题 token（Islands 配色）
- [x] 组织首页（GitHub 组织页风格层级）：`/` 默认重定向首个组织首页 `/:org`（无组织保留创建组织入口），组织头像 / 名称 / 组织设置、概览 / 仓库 / 成员 / 设置标签页、热门仓库卡片、可搜索仓库列表、组织信息 / 成员 / 快速入口侧栏；首页侧栏为 GitHub 抽屉式导航（主导航 + 快捷项 + 常用仓库）；仓库页（`/:org/:repo`）顶部「组织 / 仓库」面包屑与仓库切换下拉；素材库（素材库 / 概览 / 修订记录）、工作台 `/:org/:repo/assets`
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
- [x] 单一侧栏位置按页面切换独立内容：首页同级导航「概览 / 仓库 / 数据」（`?view` 切换内容）、仓库页面素材库 / 概览 / 修订记录、工作台资源管理器、设置分组导航；URL 统一为 `/:org/:repo`（仓库页面）与 `/:org/:repo/assets`（仓库工作台），旧 `/o/...` 自动重定向并保留查询参数
- [x] 独立侧栏与侧栏头部：首页 / 仓库页面 / 资源管理器 / 设置四个独立侧栏；统一标题 + 右侧按钮（仓库页为 + / 网格 / 更多菜单操作组），下方导航路由；仓库页面侧栏保留 `layout=compact` 并展示当前仓库信息
- [x] 首页视图与仓库素材库：首页侧栏与主区标签统一为概览 / 仓库 / 数据，`?view=` 站内切换不离开首页；概览新增最近修订聚合、仓库视图与数据摘要 / 修订分布；`/studio/props` 改为素材库（默认标签、卡片网格 / 紧凑视图、搜索 / 分类筛选、标签页，侧栏头部 + / 网格 / 更多菜单）
- [x] 设置页：`/settings` 与 `/settings/:section`（个人 / 组织结构 / 产品分组、设置搜索与 `/` 聚焦实时过滤、主题偏好、快捷键、通知、连接、我的分析、组织信息 / 成员 / 配额 / 令牌 / 使用限制、产品说明；成员 / 令牌弹窗复用）
- [x] 导轨与搜索完善：空白区 hover 光标与 Logo 一致为 pointer；导轨新增设置入口并按页面切换选中态（概览 / 仓库概览 / 搜索打开 / 设置）；Search Everywhere 增加分类标签（全部 / 文件 / 修订 / 审批 / 仓库与组织 / 操作）
- [x] Magic UI 与动效补齐：首页 / 仓库概览 / 设置页接入 BlurFade、NumberTicker、MagicCard、DotPattern、AnimatedGradientText、BorderBeam、ShimmerButton；侧栏滑入、路由入场、搜索弹层弹出与悬停过渡；`prefers-reduced-motion` 降级；浏览器实测通过
- [x] 补齐后端接口对接：组织成员管理、CLI 访问令牌、文件锁、单修订详情、对象批量协商；浏览器实测锁 / 令牌 / 成员 / 提交详情 / 批量协商
- [x] 组织首页与仓库面包屑迭代：根路径默认进入组织首页；组织首页按 GitHub 组织页组织资料 / 标签 / 仓库列表 / 成员侧栏层级重构；首页侧栏不再与内容标签对齐；仓库页面包屑下拉直接切换仓库；桌面 1440×900 与移动 390×844 浏览器实测通过，已验收并继续迭代
- [x] 抽屉内容与组织设置内化：首页 / 组织首页抽屉改为 GitHub 抽屉层级（主导航 首页 / 全部仓库 / 提交与审批 / 版本控制 + 快捷项 搜索 / 访问令牌 / 进入工作台 + 可搜索常用仓库）；组织设置从 `/settings` 迁到组织页内「设置」标签（一般情况 / 配额与用量 / 成员与权限 / 使用与限制 / 访问令牌），组织页按钮与齿轮切页内标签不跳全局设置；全局设置页精简为个人 / 产品分组，旧 `/settings/org-*` 跳转组织页；桌面与移动浏览器实测通过，待 wxys233 验收

## 5. 验收标准

- `bun run typecheck` / `bun run lint` / `bun run format:check` / `bun run build`（apps/app）全绿；后端 `bun test` 通过（43 pass）。
- `/login` 可登录 / 注册；注册开关关闭时提示。
- 根路径 `/`：已登录且已加入组织时默认重定向进入首个组织首页 `/studio`；无组织时展示创建组织入口与弹窗。组织首页 `/:org`（GitHub 组织页层级）：组织头像 / 名称 / 角色与成员数 + 右侧「组织设置」；内容页标签「概览 / 仓库 / 成员 / 设置」（概览默认，`?tab=repositories|people|settings` 切换仓库列表、成员列表与页内设置，当前标签高亮）；概览展示热门仓库卡片与可搜索仓库列表、右侧组织信息 / 成员 / 快速入口；成员管理弹窗可打开；首页 / 组织首页抽屉按 GitHub 抽屉层级展示主导航（首页 / 全部仓库 / 提交与审批 / 版本控制）、快捷项（搜索 ⌘K / 访问令牌 / 进入工作台）与可搜索的常用仓库（组织/仓库、查看全部仓库），与内容页标签不重复对齐。组织页「组织设置」按钮与抽屉齿轮切到 `?tab=settings` 页内标签，不跳转 `/settings`；页内展示一般情况 / 配额与用量 / 成员与权限 / 使用与限制 / 访问令牌卡片，成员管理 / 访问令牌弹窗可打开。旧 `/o/:org` → `/:org`、`/o/:org/r/:repo` → `/:org/:repo/assets`（保留查询参数）；带工作台查询参数的 `/:org/:repo?...` 仍按既有兼容规则重定向。
- 仓库页面 `/studio/props`（`/:org/:repo`）：顶部「组织 / 仓库」面包屑（组织名回到组织首页，仓库名下拉列出当前组织仓库并可直接切换，当前项带勾选与 slug）；默认素材库标签显示卡片网格（4 个素材卡、图标预览兜底、分类 / 修订标签与打开 / 进入资源操作）；搜索与分类 chips 过滤；`?layout=compact` 切换紧凑列表；概览（统计 MagicCard、素材组成、最近修订、仓库资源 CTA）与修订记录标签可切换；侧栏「素材库 / 概览 / 修订记录」与主区标签同步高亮；侧栏头部 +（进入资源）/ 网格 / 更多菜单（素材库 / 概览 / 修订记录 / 紧凑视图）正常；主区「进入仓库资源」跳转 `/assets`。
- 文件浏览：导航窗格带 A/M/D 标记与更改圆点；Windows 风格地址栏可后退 / 前进 / 上级 / 刷新 / 面包屑；列头排序与详细信息 / 大图标切换生效；搜索递归过滤当前子树；图片 / 音频 / bbmodel / 文本预览正常；右侧详细信息与底部状态栏联动；移动端为全屏查看器；从系统拖拽文件可打开上传弹窗并预填。
- 侧栏与抽屉：首页 / 组织首页抽屉按 GitHub 抽屉层级展示主导航（首页 / 全部仓库 / 提交与审批 / 版本控制）、快捷项（搜索 ⌘K / 访问令牌 / 进入工作台）与常用仓库（标题 + 搜索筛选、跨已加入组织显示组织/仓库、查看全部仓库），点击「提交与审批」/「版本控制」可进入工作台对应视图；抽屉头部显示当前组织名 + 组织设置入口（切到 `?tab=settings` 不跳全局设置）；仓库页面侧栏为「素材库 / 概览 / 修订记录」+ 当前仓库信息卡，工作台为资源管理器侧栏，设置侧栏为搜索 + 个人 / 产品分组路由；侧栏顶部统一标题 + 右侧按钮（仓库页为 + / 网格 / 更多菜单操作组）；仓库页标签与侧栏导航同步高亮；主内容区不出现第二个侧栏。
- 设置页 `/settings` 与 `/settings/:section`：仅个人 / 产品分组（不再含组织结构分组与组织设置分页）；侧栏标题「设置」+ 返回组织首页按钮；设置搜索输入遇到 `/` 聚焦并实时过滤；个人 / 产品分组与分页可切换且当前项高亮（导航链接 active）；主区顶部「设置」栏、用户名 +「个人偏好和设置」、个人 / 产品卡片行；连接 / 偏好设置等分页正常，访问令牌弹窗可打开，偏好设置可切换主题三选；旧 `/settings/org-general|org-members|org-quota|org-tokens|org-limits` 自动跳转组织首页 `?tab=settings`；导航导轨设置图标选中。
- Magic UI / 动效：仓库概览统计卡 MagicCard 指针高亮、DotPattern 点阵背景、渐变标题、NumberTicker 数字、ShimmerButton 主按钮、BorderBeam（登录 / 仓库卡片 / 仓库资源面板）、组织首页 / 设置页 BlurFade 与设置页 MagicCard 卡片正常；侧栏滑入、路由视图入场、搜索弹层弹出与悬停过渡生效；`prefers-reduced-motion` 下关闭动画；1440 与 390 无横向溢出。
- 后端接口：成员管理、访问令牌、文件锁、单修订详情、对象批量协商在用户端均有入口并可用；`bun run typecheck/lint/format:check/build` 与 `bun test` 全绿。
- 审批：待审批单可通过 / 拒绝；通过后可合并主线；合并后 tree / 修订 / 差异更新。
- 版本控制：有可读的提交图谱 + log；点击提交显示提交详情，底部变更列表切换文件进行新旧对比；“查看此版本文件”回到该修订文件浏览。
- 双击 Shift（或 ⌘K）打开 Search Everywhere：顶部输入 + 分类标签（全部 / 文件 / 修订 / 审批 / 仓库与组织 / 操作）+ 分组结果，可搜索文件 / 修订 / 审批单 / 仓库 / 组织并回车跳转；仓库结果进入仓库概览，文件 / 修订 / 审批深链进入 `/:org/:repo/assets?...`；搜索弹层打开时导轨搜索图标选中。
- 应用外壳：桌面 / Web 显示图标导轨 + 唯一侧栏位置（按页面切换首页 / 组织首页抽屉、仓库页面、资源管理器、设置侧栏内容）+ 底部组织 / 账号入口（弹层信息、组织首页 / 成员管理、「切换组织」二级菜单、访问令牌、退出登录）；侧栏头部标题 + 右侧按钮（组织首页 / 工作台显示组织名 + 组织设置页内入口；仓库页为 + / 网格 / 更多菜单操作组；设置页为返回组织首页）；导轨按页面高亮选中态（组织首页 / 仓库概览 / 搜索 / 设置）、空白区 hover 光标与 Logo 一致；无独立展开 / 收起按钮，仅 Logo 悬停切换图标 / 点击切换、导轨空白区点击切换（**侧栏内容区点击不收起**）；拖拽导轨 / 侧栏边缘缩放、⌘B / Ctrl+B 快捷键正常；手机端保留旧外壳。
- 桌面 / Web 仓库工作台（`/:org/:repo/assets`）：外壳侧栏目录 / 分类、缩略图 / 图标 / 列表视图、搜索 / 排序、右侧预览 / 版本 / 审批详情（含放大预览）、底部变更 / 历史 / 审批抽屉、修订切换与历史只读提示、提交详情对比与审批弹窗均正常；1440 / 1280 / 1024 / 960 无横向溢出。
- 手机端（390×844）：`/`、`/:org`（含页内 `?tab=settings`）、`/:org/:repo`、`/:org/:repo/assets`、`/settings` 单列布局无横向溢出，文件查看器 / 审批详情 / 提交详情可进入并返回，上传弹窗可开关。
- 浏览器控制台无运行时错误（登录页未登录时 `/auth/me` 的 401 属预期）。

## 6. 风险 / 待定

- bbmodel 预览是简化等距渲染（忽略旋转 / 动画 / 逐面 UV 细节）。
- 预览用 blob URL，大文件占内存；后续可改 Range 流 / 预签名直链。
- 服务端静态托管 SPA（`/` 与 `/admin`）尚未接入，当前靠 Vite dev / preview。
- 未入库端到端自动化（本轮用 CDP 脚本人工验证）；后续可引入 Playwright。
- “main / 主线”只是把单线修订历史以 Git 风格呈现，**不引入分支 / 合并能力**（PRD 明确 MVP 不做分支）。
