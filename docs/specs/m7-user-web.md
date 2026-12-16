# 功能规格：M7 用户端 Web（apps/app）

> 状态：开发中（待 wxys233 验收前端）　·　关联 PRD：FR-11、FR-13　·　分支：feature/m7-user-web

## 1. 背景与目标

第一期 M7：用 **shadcn/ui**（radix-nova，经 shadcn CLI 管理）+ Tailwind v4 + **Magic UI**（组件保留在 `packages/ui`）做用户端 Web SPA：登录 / 注册、组织与仓库、文件浏览与预览（图片 / bbmodel / 音频）、上传并提交审批单、审批（通过 / 拒绝 / 合并）、修订历史与差异。
界面经过重设计：整体参照 **JetBrains IntelliJ IDEA（New UI / Islands）** 的配色与桌面 App 布局，仓库文件视图采用**Windows 资源管理器风格**——左侧导航窗格贴合内容区左上角、顶部视图切换与命令栏、Windows 风格地址栏（前进 / 后退 / 上级 / 刷新 / 面包屑）与搜索框、可排序的详细信息列表与大图标视图、右侧详细信息面板；侧边栏可收起并以 GitHub 风格的带遮罩浮层抽屉展开；保留 IDEA 的“灵魂功能”：**Search Everywhere（双击 Shift）** 与**版本控制视图（提交图谱 + log + 提交详情）**；支持从操作系统拖拽文件上传与手机端适配。

## 2. 需求（要什么）

- 技术栈：React 19 + Vite + Tailwind v4 + shadcn/ui（组件在 `packages/ui`）+ Magic UI（`packages/ui` 保留导出）+ TanStack Query + TanStack Table（v9 `useTable`）+ react-hook-form + zod + lucide-react + sonner；路由 `react-router-dom`。
- 主题：自写轻量 ThemeProvider（`packages/ui/src/lib/theme.tsx`，**默认跟随系统**，支持浅色 / 深色 / 跟随系统三选，localStorage `allin-theme`，`dark` class 写 `<html>`）。颜色 token 对齐 IntelliJ Islands 主题（深色 `#1E1F22 / #2B2D30 / #2F3136`、强调色 `#3871E1`、选区 `#2A4371`；浅色 `#E9EAEE / #FFFFFF`、选区 `#D0DFFE`），定义于 `packages/ui/src/styles.css`（`--ide-*` 变量 + 覆写 shadcn 变量）。
- 应用外壳（AppShell）：
  - 顶部标题栏：品牌与组织面包屑（组织 / 仓库，可点击跳转）、Search Everywhere 触发按钮；主题切换与退出登录收进用户头像菜单（账号信息、浅色 / 深色 / 跟随系统、退出登录），不保留汉堡菜单、窗口控制按钮与全局状态栏。
  - 双击 **Shift**（≤450ms 两次）或 `⌘K` / `Ctrl+K` 唤起 **Search Everywhere**：弹层实时搜索当前仓库的文件（最新修订树）、修订（commits）、提交与审批、当前组织仓库、我加入的组织与常用操作（视图切换 / 主题）；`↑↓` 选择、`Enter` 执行、`Esc` 关闭；支持按空格分词匹配。
- 页面：
  - `/login`：IDE 扁平风格登录 / 注册 Tabs；注册受开关控制（`REGISTRATION_DISABLED` 时提示联系管理员）；登录后跳转 `/`。
  - `/`：组织总览（统计卡片 + 组织列表 + 创建组织弹窗）。
  - `/o/:org`：组织页（统计 + 仓库列表 + 创建仓库弹窗，需要 `repo.create`；「成员」弹窗可查看成员列表，所有者 / 管理员可按邮箱添加成员、调整角色、移除成员——对应 `GET/POST/PATCH/DELETE /orgs/:org/members`）。
  - `/o/:org/r/:repo`：**仓库工作台（Windows 资源管理器风格）**，支持 URL 深链参数 `view=files|review|git`、`dir`、`rev`、`file`、`commit`、`submission`：
    - 侧边栏贴合内容区左上角（与视图切换栏并排，不再被命令栏 / 地址栏压到下方）；桌面端可收起，收起后左上角出现展开按钮，以带遮罩的浮层抽屉打开（Esc / 点击遮罩关闭，「固定」回到停靠）；移动端同样以浮层抽屉访问导航窗格 / 审批队列 / 提交图谱。
    - 顶部：视图 Tabs（文件 / 提交与审批 / 版本控制）+ 命令栏（修订选择 / 排序 / 查看 / 文件锁 / 面板折叠 / 上传）。
    - **文件浏览（files，Windows 资源管理器风格）**：左侧导航窗格（快速访问 / 此电脑文件夹树 / 最近更改，文件夹带更改圆点）；主区顶部为 Windows 风格地址栏（后退 / 前进 / 上级 / 刷新 / 面包屑）与搜索框（当前目录子树递归过滤）；文件列表支持详细信息视图（名称 / 修改日期 / 类型 / 大小，可点击列头排序）与大图标视图，可切换排序依据 / 方向 / 视图；右侧详细信息面板（图片 / 音频 / bbmodel / 文本预览 + 属性：类型 / 大小 / 修改日期 / 修订 / sha256 / 状态 / 下载 / 复制路径）；双击文件打开全屏查看器；移动端切换为卡片网格 + 全屏查看器。
    - **提交与审批（review）**：审批队列（待处理筛选、状态 chip）；审批详情（描述、变更列表、评审记录、评审意见 + 通过 / 拒绝、已通过后合并主线）；步骤条（提交 → 评审 → 合并）；移动端改为列表 → 详情两级页面（带返回按钮）。
    - **版本控制（git）**：线性提交图谱 + log（`main`，`rN`）；提交详情（通过 `GET /commits/:rev` 获取，提交信息、作者、变更文件）与选中文件的新旧对比（左 rN-1 / 右 rN，图片 / 音频 / bbmodel / 文本预览）；“查看此版本文件”跳回该修订文件浏览；移动端同样为列表 → 详情两级页面。
    - **文件锁弹窗**：命令栏入口；列出有效锁、按路径加锁（默认填入选中文件）、解锁（持锁人或 `lock.force`）——对应 `GET/POST/DELETE /locks`。
  - 拖拽上传与对象协商：从操作系统文件管理器把文件拖入仓库工作台，自动打开「上传并提交」弹窗并预填文件；弹窗内也可选择 / 拖入文件，提交时在浏览器内计算 sha256，先经 `POST /objects/batch` 协商（已存在对象跳过上传，新对象做配额预检后逐个 `PUT`），再创建审批单。
  - 用户菜单「访问令牌」弹窗：CLI 个人访问令牌列表、创建（明文仅显示一次、可复制）与撤销——对应 `GET/POST/DELETE /auth/tokens`。
- 预览 MIME：对象下载接口统一 `application/octet-stream`，前端按扩展名构造 Blob（`mimeForPath`）+ `URL.createObjectURL` 预览图片 / 音频；文本文件拉取对象内容按行展示。
- 移动端适配：≤820px 使用 `use-media-query` 切换单列布局——隐藏目录树与详细信息面板（改用全屏查看器）；标题栏收紧为品牌 / 搜索 / 用户菜单；`/`、`/o/:org` 与仓库页在 390×844 下无横向溢出。
- 运行方式：`bun run dev:server` + `cd apps/app && bun run dev`（Vite 代理 `/api` → `http://localhost:3000`）；生产构建 `bun run build`（产物 `apps/app/dist`）。

## 3. 设计（怎么做）

- 样式：`packages/ui/src/styles.css` 定义 `--ide-*` token 与 `.ide-*` / `.win-*` 类（标题栏 / 工具窗口 / 视图 Tabs / Windows 地址栏 / 导航窗格 / 文件列表 / 详细信息 / 浮层侧边栏 / 文件预览 / 审批 / 提交对比 / 移动端查看器 / Search 弹层 / 登录页）；`apps/app/src/index.css` 只保留 Tailwind 入口。
- 页面：`src/pages/{login,orgs,org,repo}-page.tsx`。
- 应用外壳与全局搜索：`src/components/app-shell.tsx`（桌面 / Web：图标导轨（Logo 悬停切换展开 / 收起图标、空白导轨点击展开、侧栏边缘拖拽缩放）+ 工作区侧栏（仅当前组织仓库）+ 底部组织 / 账号弹层（组织信息与成员数、组织页 / 成员管理、「切换组织」二级菜单、访问令牌、退出登录）+ 双击 Shift / ⌘K / ⌘B 监听；手机端暂保留旧标题栏外壳）、`src/components/ide/search-everywhere.tsx`（聚合搜索弹层）、`src/lib/use-media-query.ts`（响应式断点）。
- 通用 IDE 外壳组件（共享）：`packages/ui/src/components/ide/`：`window-title-bar` / `tool-window` / `status-bar` / `property-list` / `search-field`；IDE 主题 token 与样式在 `packages/ui/src/styles.css`。
- 复用的 shadcn 组件：Button / Badge / Tabs / Input / Textarea / ScrollArea / Tooltip / Dialog / DropdownMenu / Select / Card / Label；复用的 Magic UI 组件：BlurFade（组织页 / 登录页入场）、NumberTicker（组织统计）、BorderBeam（登录卡片）。
- 响应式：CSS 断点 1280 / 1120 / 960 / 820 / 760 逐级收缩侧栏宽度、隐藏标题栏次要项、切换搜索图标入口、图片预览自适应缩放；≤820px 走移动端布局（全屏文件查看器 + 列表 → 详情两级导航），窄屏不再出现文字换行 / 控件挤压。
- 仓库工作台：`src/components/repo/`：`file-preview.tsx`、`file-type-icon.tsx`、`repo-file-tree.tsx`（Windows 导航窗格）、`repo-files-view.tsx`（详细信息列表 + 大图标网格）、`repo-git-log.tsx`、`repo-review-queue.tsx`、`repo-review-view.tsx`、`repo-commit-view.tsx`、`repo-changes-panel.tsx`、`locks-dialog.tsx`；`new-submission-dialog.tsx`、`bbmodel-preview.tsx`；组织成员弹窗 `members-dialog.tsx`、令牌弹窗 `token-dialog.tsx`。
- 共享包：shadcn/ui + Magic UI 组件放在 `packages/ui`（`src/components`、`src/lib/{utils,theme}`、`src/styles.css`），API 客户端放在 `packages/api-client`；`apps/app` 通过 `@allin-assets/ui` / `@allin-assets/api-client` 引用（业务库 `src/lib/{format,permissions}`）。
- 数据：TanStack Query 缓存键（`['org',org]`、`['repo',org,repo]`、`['tree',org,repo,rev]`、`['commits',org,repo]`、`['commit',org,repo,rev]`、`['submissions',org,repo]`、`['submission',org,repo,id]`、`['diff',org,repo,from,to]`、`['members',org]`、`['repos',org]`、`['locks',org,repo]`、`['tokens']`、`['me']`）在页面、外壳与搜索之间共享；`packages/api-client` 已覆盖用户端全部可用接口（成员 / 令牌 / 锁 / 修订详情 / 对象批量协商；管理员接口属于 M8）。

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
- [x] 资源管理器式重构：视图 Tabs + 命令栏 + 地址栏面包屑 + 目录树 + 文件网格 + 右侧详细信息；移动端全屏查看器与两级详情；拖拽文件上传
- [x] 精简外壳：去掉汉堡菜单 / 窗口控制 / 全局状态栏，主题与退出登录收进用户头像菜单
- [x] 浏览器工具逐项点测（桌面 1440×900 + 移动 390×844）：登录 / 视图切换 / 目录与文件选择 / 复制路径 / 搜索跳转 / 面板折叠 / 审批通过合并 / 退出登录 / 拖拽上传 / 移动端查看器
- [x] 桌面 / Web 统一工作台（资源管理器 × 版本管理）：目录 / 分类导航、缩略图 / 图标 / 列表、预览 / 版本 / 审批详情、底部变更 / 历史 / 审批抽屉、修订选择 / 历史只读提示 / 提交详情与审批弹窗；手机端暂保留旧布局待单独设计
- [x] 应用外壳框架重构：图标导轨（组织总览 / 组织 / 仓库工作台 / 搜索 / 主题 / 侧栏收起）+ 工作区侧栏（组织与当前组织仓库）+ 底部组织 / 账号弹层（成员数、组织页 / 成员管理、切换组织、访问令牌、退出登录）；手机端暂保留旧外壳
- [x] 应用外壳交互细化：Logo 悬停切换展开 / 收起图标；折叠后空白导轨点击展开；拖拽导轨边缘或侧栏右缘缩放（宽度持久化）；⌘B / Ctrl+B 快捷切换；侧栏仅展示当前组织仓库，组织切换收进底部弹层「切换组织」二级菜单
- [x] Windows 资源管理器风格文件视图：导航窗格（快速访问 / 此电脑 / 最近更改）、前进后退上下级刷新、面包屑、递归搜索、列排序、详细信息 / 大图标视图、双击查看器
- [x] 侧边栏补齐左上角 + 可收起浮层抽屉（遮罩 / Esc / 固定）+ 移动端浮层导航
- [x] 补齐后端接口对接：组织成员管理、CLI 访问令牌、文件锁、单修订详情、对象批量协商；浏览器实测锁 / 令牌 / 成员 / 提交详情 / 批量协商

## 5. 验收标准

- `bun run typecheck` / `bun run lint` / `bun run format:check` / `bun run build`（apps/app）全绿；后端 `bun test` 通过（43 pass）。
- `/login` 可登录 / 注册；注册开关关闭时提示。
- 组织页 / 仓库页可创建并进入；标题栏面包屑反映当前组织 / 仓库；用户菜单内可切换主题与退出登录（退出后跳转 `/login`），无汉堡菜单 / 窗口控制 / 全局状态栏。
- 文件浏览：导航窗格带 A/M/D 标记与更改圆点；Windows 风格地址栏可后退 / 前进 / 上级 / 刷新 / 面包屑；列头排序与详细信息 / 大图标切换生效；搜索递归过滤当前子树；图片 / 音频 / bbmodel / 文本预览正常；右侧详细信息与底部状态栏联动；移动端为全屏查看器；从系统拖拽文件可打开上传弹窗并预填。
- 仓库侧边栏：桌面端贴合内容区左上角，可收起并以浮层抽屉展开（遮罩 / Esc 关闭 / 固定回停靠），移动端可通过浮层访问导航窗格 / 审批队列 / 提交图谱。
- 后端接口：成员管理、访问令牌、文件锁、单修订详情、对象批量协商在用户端均有入口并可用；`bun run typecheck/lint/format:check/build` 与 `bun test` 全绿。
- 审批：待审批单可通过 / 拒绝；通过后可合并主线；合并后 tree / 修订 / 差异更新。
- 版本控制：有可读的提交图谱 + log；点击提交显示提交详情，底部变更列表切换文件进行新旧对比；“查看此版本文件”回到该修订文件浏览。
- 双击 Shift（或 ⌘K）打开 Search Everywhere，可搜索文件 / 修订 / 审批单 / 仓库 / 组织并回车跳转。
- 应用外壳：桌面 / Web 显示图标导轨 + 工作区侧栏（只展示当前组织仓库与选中态）+ 底部组织 / 账号入口（弹层信息、组织页 / 成员管理、「切换组织」二级菜单、访问令牌、退出登录）；Logo 悬停切换展开 / 收起图标、折叠后点击空白导轨展开、拖拽边缘缩放、⌘B / Ctrl+B 快捷键正常；手机端保留旧外壳。
- 桌面 / Web 统一工作台：左侧目录 / 分类、缩略图 / 图标 / 列表视图、搜索 / 排序、右侧预览 / 版本 / 审批详情（含放大预览）、底部变更 / 历史 / 审批抽屉、修订切换与历史只读提示、提交详情对比与审批弹窗均正常；1440 / 1280 / 1024 / 960 无横向溢出。
- 手机端（390×844）：单列布局无横向溢出，文件查看器 / 审批详情 / 提交详情可进入并返回，上传弹窗可开关。
- 浏览器控制台无运行时错误（登录页未登录时 `/auth/me` 的 401 属预期）。

## 6. 风险 / 待定

- bbmodel 预览是简化等距渲染（忽略旋转 / 动画 / 逐面 UV 细节）。
- 预览用 blob URL，大文件占内存；后续可改 Range 流 / 预签名直链。
- 服务端静态托管 SPA（`/` 与 `/admin`）尚未接入，当前靠 Vite dev / preview。
- 未入库端到端自动化（本轮用 CDP 脚本人工验证）；后续可引入 Playwright。
- “main / 主线”只是把单线修订历史以 Git 风格呈现，**不引入分支 / 合并能力**（PRD 明确 MVP 不做分支）。
