# 功能规格：M7 用户端 Web（apps/app）

> 状态：开发中（待 wxys233 验收前端）　·　关联 PRD：FR-11、FR-13　·　分支：feature/m7-user-web

## 1. 背景与目标

第一期 M7：用 **shadcn/ui**（radix-nova，经 shadcn CLI 管理）+ Tailwind v4 + **Magic UI** 动效做用户端 Web SPA：登录 / 注册、组织与仓库、文件浏览与预览（图片 / bbmodel / 音频）、上传并提交审批单、审批（通过 / 拒绝 / 合并）、修订历史与差异。风格：暗色紫调主题、玻璃拟态卡片、点阵背景与克制的入场动效。

## 2. 需求（要什么）

- 技术栈：React 19 + Vite + Tailwind v4 + shadcn/ui（`bun x shadcn@latest`，组件在 `src/components/ui/`）+ Magic UI（shadcn registry：`blur-fade` / `border-beam` / `number-ticker` / `magic-card` / `shimmer-button` / `animated-gradient-text` / `dot-pattern`，依赖 `motion`）+ TanStack Query + TanStack Table（v9 `useTable`）+ react-hook-form + zod + lucide-react + sonner；路由 `react-router-dom`。
- 页面：
  - `/login`：登录 / 注册 Tabs；注册受开关控制（`REGISTRATION_DISABLED` 时提示联系管理员）；登录后跳转 `/`。
  - `/`：组织列表（MagicCard 卡片、角色徽章、配额信息）+ 创建组织弹窗。
  - `/o/:org`：仓库列表 + 统计（仓库数、累计修订、容量上限）+ 创建仓库（需要 `repo.create`）。
  - `/o/:org/r/:repo`：Tab —— 文件浏览 / 提交与审批 / 修订历史 / 差异。
- 文件浏览：路径树 + 搜索 + 修订选择 + 预览（图片 blob URL、音频 `<audio>`、bbmodel canvas 等距简化预览、其它显示下载）；「上传并提交」弹窗（文件选择、路径可编辑、按当前树自动判断 add / modify、浏览器内算 sha256 并 PUT 上传、创建审批单）。
- 提交与审批：TanStack Table 列表（状态过滤、刷新）；详情弹窗（变更列表、评审记录、评审意见 + 通过 / 拒绝、通过后合并主线）。
- 预览 MIME：对象下载接口统一 `application/octet-stream`，前端按扩展名构造 Blob（`mimeForPath`）+ `URL.createObjectURL` 预览图片 / 音频。
- 主题：自写轻量 ThemeProvider（`src/lib/theme.tsx`，默认 dark、可切换 light、localStorage `allin-theme`）。
- 运行方式：`bun run dev:server` + `cd apps/app && bun run dev`（Vite 代理 `/api` → `http://localhost:3000`）；生产构建 `bun run build`（产物 `apps/app/dist`）。

## 3. 设计（怎么做）

- 初始化：Tailwind v4（`@tailwindcss/vite`）+ tsconfig `paths` 别名 `@/*` → 运行 `bun x shadcn@latest init -y -b radix -p nova` 生成 `components.json` 与主题变量；组件用 `bun x shadcn@latest add ...` 安装；Magic UI 用 shadcn registry URL 安装（`https://magicui.design/r/<name>.json`）。
- 页面：`src/pages/{login,orgs,org,repo}-page.tsx`；组件：`app-shell`、`repo-files-tab`、`repo-submissions-tab`、`submission-detail-dialog`、`new-submission-dialog`、`bbmodel-preview`、`repo-commits-tab`、`repo-diff-tab`、`stat-card`。
- 共享包：shadcn/ui + Magic UI 组件放在 `packages/ui`（`src/components`、`src/lib/{utils,theme}`、`src/styles.css`），API 客户端放在 `packages/api-client`；`apps/app` 通过 `@allin-assets/ui` / `@allin-assets/api-client` 引用（业务库 `src/lib/{format,permissions}`）。

## 4. 任务拆分

- [x] Tailwind v4 + shadcn CLI 初始化（`radix-nova` / preset `nova`）
- [x] 抽共享包：`packages/ui`（组件 + 主题）与 `packages/api-client`（类型化客户端）
- [x] shadcn 基础组件 + Magic UI 动效组件
- [x] API 客户端 / 格式化 / 权限 / 主题
- [x] 布局壳 + 登录页 + 组织页 + 仓库页
- [x] 文件浏览 + 预览（图片 / 音频 / bbmodel）+ 上传提交
- [x] 提交与审批（TanStack Table + 详情弹窗 + 评审 / 合并）
- [x] 修订历史 + 差异
- [x] 真机验证（headless Chromium + CDP 截图 / UI 交互）
- [x] 文档同步：PRD、CHANGELOG

## 5. 验收标准

- `bun run typecheck` / `bun run lint` / `bun run format:check` / `bun run build`（apps/app）全绿。
- `/login` 可登录 / 注册；注册开关关闭时提示。
- 组织页 / 仓库页可创建并进入。
- 文件浏览：图片 / 音频 / bbmodel 预览正常；可上传并创建审批单。
- 审批：待审批单可通过 / 拒绝；通过后可合并主线；合并后 tree / 修订历史 / 差异更新。
- 浏览器控制台无运行时错误（登录页未登录时 `/auth/me` 的 401 属预期）。

## 6. 风险 / 待定

- bbmodel 预览是简化等距渲染（忽略旋转 / 动画 / 逐面 UV 细节）。
- 预览用 blob URL，大文件占内存；后续可改 Range 流 / 预签名直链。
- 服务端静态托管 SPA（`/` 与 `/admin`）尚未接入，当前靠 Vite dev / preview。
- 未入库端到端自动化（本轮用 CDP 脚本人工验证）；后续可引入 Playwright。
