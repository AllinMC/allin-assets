# 变更日志

本项目所有重要变更记录于此。

格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## 未发布版本

### 新增

- 项目初始化：SDD 文档（PRD / ARCHITECTURE / API / OPERATIONS / SECURITY）与治理脚手架（`.claude/rules`、`docs/CONTRIBUTING.md`、`docs/specs`、`docs/adr`）。
- 补充平台配置、组织配额与管理员引导的需求与架构（FR-25~FR-27、ADR-0008 / ADR-0009），并补齐工程结构、配置项、并发与事务约定等章节。
- 新增 PR 工作流规则（`.claude/rules/pr-workflow.md`）：全部走 PR、一个 PR = 一个完整的功能或修复、PR 合入用 Squash merge、简单文档 / 发布 commit 可直推。
- 工程骨架（M1）：bun workspace + `packages/protocol`（zod 契约）+ `apps/server`（Hono + `/health` + Drizzle schema + bun:sqlite 迁移）+ 四端空壳（`apps/app`、`apps/admin`、`apps/cli`）。
- 账号 / 组织 / 权限（M2）：注册（受注册开关控制，默认关闭）、登录会话、CLI 令牌、组织与成员、角色→权限点、平台配置（注册开关 / 默认配额）与管理员引导（环境变量 + 管理端一次性）。
- 分层与分包结构：server 按 `domain / application / infrastructure / interfaces` 分层并按上下文（auth / org / admin / settings）分目录；`packages/protocol` 按上下文分目录 + `index.ts` 出口；新增 `.claude/rules/package-structure.md`。
- 仓库 / 对象存储 / 传输（M3）：组织下创建仓库与路径树；内容寻址对象存储（按组织隔离、sha256 去重与上传校验）；可插拔 `StorageDriver`（local 磁盘 + S3 兼容）；`objects/batch` + `PUT/GET`（Range）；组织配额校验（403 `QUOTA_EXCEEDED`）。
- 提交与修订（M4）：审批单创建 / 列表 / 详情（校验路径、对象与基线）；`merge` 生成自增修订号与路径树（仅 `approved` 且基线 = 最新）；`commits` 修订历史 / 单修订查询与 `diff` 差异；并发合并冲突保护（409）。
- 审批流 / 文件锁 / 审计（M5）：评审 approve / reject 与状态机校验；路径级文件锁（加锁 / 续期 / 过期回收 / `lock.force` 强制解锁）并阻塞他人提交与合并；关键操作审计日志（登录、成员变更、提交、评审、合并、锁）。
- CLI `aa`（M6）：login / org / repo / clone / status / add / commit / log / diff / update / revert / lock；集中式工作副本（`.aa/` 元数据、清单、暂存）；`bun build --compile` 单文件可执行。
- 用户端 Web（M7）：shadcn/ui + Tailwind v4 + Magic UI 动效；登录 / 注册、组织与仓库、文件浏览与预览（图片 / bbmodel 简化等距 / 音频）、上传并提交、审批通过 / 拒绝 / 合并、修订历史与差异。
- 用户端 Web 界面重设计（M7）：IntelliJ IDEA（Islands）风格的桌面式工作台——标题栏（工程 / 主线切换、全局搜索、窗口控制）、双侧工具窗口 + 底部变更面板 + 状态栏，暗 / 亮主题 token 对齐 Islands 配色；仓库工作台整合项目文件树、图片 / 音频 / bbmodel / 文本预览、属性面板、审批队列与详情、变更列表；新增 Search Everywhere（双击 Shift / ⌘K，聚合搜索文件 / 修订 / 审批单 / 仓库 / 组织 / 操作）；新增版本控制视图（线性提交图谱 + log、提交详情与文件新旧对比）。

### 变更

- 用户端 Web 的 IDE 外壳通用组件（标题栏 / 图标条 / 工具窗口 / 编辑器标签 / 状态栏 / 属性列表 / 搜索框）抽到 `packages/ui/src/components/ide`，IDE 主题 token 与样式移入 `packages/ui/src/styles.css`；工作台与页面的按钮、徽标、输入、弹层改为复用 shadcn 组件，组织页 / 登录页恢复 Magic UI 动效（BlurFade / NumberTicker / BorderBeam）。

### 修复

- 用户端 Web：修复窄窗口下标题栏文字换行、控件挤压与面板溢出的问题（新增 1280 / 1120 / 960 / 760 响应式断点：收缩侧栏宽度、隐藏次要标题栏项与右栏、切换为搜索图标入口、图片预览自适应缩放）；修复登录页已登录分支提前 return 导致的 hooks 数量不一致错误。

### 移除

> 发版时把"未发布版本"段切成 `## [X.Y.Z] - YYYY-MM-DD`，再新建空的"未发布版本"段。
