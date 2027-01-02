# 产品需求文档（PRD）：AllinAssets

> 第 4 节登记产品范围和交付状态，第 6 节定义版本验收。工作规格说明实施方案，GitHub 工单跟踪任务与证据。

## 1. 背景与目标

美术资源（贴图、模型、字体、音效等二进制资产）目前散落在各代码仓库与本地磁盘中，缺少统一的版本管理、审批与协作机制：二进制文件不可合并，Git 式分布式模型对美术资产并不适合；跨仓库复用困难；素材版本容易漂移。

**一句话价值主张**：一个集中式、多租户的游戏资产管理平台——服务端是唯一真源，提供 git 式 CLI、审批流、资产预览与可插拔存储后端。

### 非目标

- 不做代码托管（不替代 GitHub / GitLab；代码仍在原处）。
- 不做通用 Git 仓库托管，也不做 Git 协议兼容（Git LFS 兼容端点放到 P2）。
- Web 提供预览、轻编辑和模型回导。完整模型制作在 Blockbench 中完成，实时协同编辑不在范围内。
- 不做计费、结算、社交等与资产管理无关的能力。

## 2. 角色

- **组织成员（artist）**：上传、检出、提交资产，发起审批。使用 Blockbench 插件时沿用个人权限。
- **评审人（reviewer）**：审批提交（通过 / 拒绝）。
- **组织管理员（admin / owner）**：管理本组织成员、角色与设置。
- **平台管理员（管理端）**：独立用户体系，管理所有组织及其用户与权限、组织配额、平台配置（注册开关、默认配额）与审计。
- **CLI 用户**：用 `aa` 命令行的开发者 / 美术。
- **构建任务**凭仓库级只读令牌获取固定发行版。

## 3. 用户故事

- 作为美术，我希望把贴图 / 模型 / 音效上传到资产库并看到历史版本，以便不依赖代码仓库也能版本化素材。
- 作为开发者，我希望用熟悉的 git 式命令（`aa status` / `aa commit` / `aa log`）操作资产库，以便不用学新东西。
- 作为评审人，我希望在浏览器里看到图片 / 模型 / 音频的预览后批准或拒绝提交，以便控制入库质量。
- 作为组织管理员，我希望把账号分配到不同角色（admin / reviewer / artist），以便控制谁能做什么。
- 作为平台管理员，我希望有一个独立的管理端来管理组织与账号，以便多租户安全隔离。
- 作为平台管理员，我希望在管理端开关公开注册、设置默认组织配额并调整各组织的配额，以便控制资源用量与准入。
- 作为用户，我希望不同组织之间的数据彼此隔离，以便一个租户看不到另一个租户的资产。
- 作为项目开发者，我希望在 Gradle 中指定插件版本和资源锁文件，让本地和持续集成构建使用同一批资源。
- 作为美术，我希望在 Blockbench 中打开仓库模型，修改后能在另一台设备看到自己的暂存内容，再由工作台提交审批。

## 4. 功能需求（FR）

优先级 P1、P2、P3 分别对应第一、二、三期。FR 编号长期稳定，工单号由 GitHub 分配，以末列链接为准。

| 编号 | 需求 | 优先级 | 状态 | 工单 |
|---|---|---|---|---|
| FR-01 | 组织（租户）管理：创建组织、查看组织信息 | P1 | 开发中 | [#1](https://github.com/AllinMC/allin-assets/issues/1) |
| FR-02 | 账号与认证：用户注册 / 登录 / 登出；Web 会话与 CLI 个人访问令牌 | P1 | 开发中 | [#2](https://github.com/AllinMC/allin-assets/issues/2) |
| FR-03 | 角色与权限分级：组织内角色（owner / admin / reviewer / artist）+ 权限点校验 | P1 | 开发中 | [#3](https://github.com/AllinMC/allin-assets/issues/3) |
| FR-04 | 资产仓库（repo）：组织下创建仓库，浏览路径树 | P1 | 开发中 | [#4](https://github.com/AllinMC/allin-assets/issues/4) |
| FR-05 | 内容寻址对象存储：按 sha256 存储、去重、上传校验 | P1 | 开发中 | [#5](https://github.com/AllinMC/allin-assets/issues/5) |
| FR-06 | 存储后端可插拔：本地磁盘 + S3 兼容 | P1 | 开发中 | [#6](https://github.com/AllinMC/allin-assets/issues/6) |
| FR-07 | 集中式工作副本：checkout / update / status（`.aa/` 元数据，只保存当前版本） | P1 | 开发中 | [#7](https://github.com/AllinMC/allin-assets/issues/7) |
| FR-08 | 提交与修订：add + commit 生成修订号（revision） | P1 | 开发中 | [#8](https://github.com/AllinMC/allin-assets/issues/8) |
| FR-09 | 历史与差异：log / show / diff | P1 | 开发中 | [#9](https://github.com/AllinMC/allin-assets/issues/9) |
| FR-10 | 审批流：submission → review → 通过 / 拒绝 → 合入主线 | P1 | 开发中 | [#10](https://github.com/AllinMC/allin-assets/issues/10) |
| FR-11 | 资产预览：图片、BBModel 骨骼和动画关键帧可视化编辑、音频波形、字体和源码。支持简单编辑与暂存 | P1 | 开发中 | [#11](https://github.com/AllinMC/allin-assets/issues/11) |
| FR-12 | CLI `aa`：git 式命令集 | P1 | 开发中 | [#12](https://github.com/AllinMC/allin-assets/issues/12) |
| FR-13 | 用户端 Web：可停靠工作区、横纵布局与折叠、浏览、上传、个人服务端暂存、跨端续编、成品目录编排与归档、提交、审批、预览 | P1 | 开发中 | [#13](https://github.com/AllinMC/allin-assets/issues/13) |
| FR-14 | 独立管理端。平台管理员管理组织、成员角色和平台配置，查看管理员列表与平台审计，组织配额见 FR-27 | P1 | 计划 | [#14](https://github.com/AllinMC/allin-assets/issues/14) |
| FR-15 | 审计日志：记录关键操作（登录、提交、审批、权限变更） | P1 | 开发中 | [#15](https://github.com/AllinMC/allin-assets/issues/15) |
| FR-16 | 文件锁：独占锁定 / 解锁 | P1 | 开发中 | [#16](https://github.com/AllinMC/allin-assets/issues/16) |
| FR-17 | Electron 桌面壳：复用用户端 Web SPA | P2 | 计划 | [#17](https://github.com/AllinMC/allin-assets/issues/17) |
| FR-18 | 第三方云盘存储后端（WebDAV / rclone） | P2 | 计划 | [#18](https://github.com/AllinMC/allin-assets/issues/18) |
| FR-19 | Git LFS 协议兼容端点 | P2 | 计划 | [#19](https://github.com/AllinMC/allin-assets/issues/19) |
| FR-20 | 分支与合并（branch / merge） | P2 | 计划 | [#20](https://github.com/AllinMC/allin-assets/issues/20) |
| FR-21 | 用量统计报表 | P2 | 计划 | [#21](https://github.com/AllinMC/allin-assets/issues/21) |
| FR-22 | 通知（站内 / 邮件 / Webhook） | P2 | 计划 | [#22](https://github.com/AllinMC/allin-assets/issues/22) |
| FR-23 | 标签 / 元数据 / 全文搜索 | P3 | 计划 | [#23](https://github.com/AllinMC/allin-assets/issues/23) |
| FR-24 | 桌面端自动更新 | P3 | 计划 | [#24](https://github.com/AllinMC/allin-assets/issues/24) |
| FR-25 | 注册开关：管理端可开启 / 关闭公开注册 | P1 | 开发中 | [#25](https://github.com/AllinMC/allin-assets/issues/25) |
| FR-26 | 管理员引导：环境变量首建首个管理员；管理端支持一次性引导 | P1 | 开发中 | [#26](https://github.com/AllinMC/allin-assets/issues/26) |
| FR-27 | 默认配额与单组织配额分别设置单对象大小和总容量，支持不限。按最新限制校验写入，允许清理已有超额草稿 | P1 | 开发中 | [#27](https://github.com/AllinMC/allin-assets/issues/27) |
| FR-28 | 按已合并修订发行不可覆盖的版本。支持贴图预设、自定义目录、Web 与 CLI 历史和版本锁、可下载的 Gradle 脚本，以及按仓库签发、跟踪和撤销有期限的只读构建令牌 | P1 | 开发中 | [#37](https://github.com/AllinMC/allin-assets/issues/37) |
| FR-29 | Gradle 二进制插件。按版本接入，兼容 FR-28 的单仓和多仓锁，校验归档及文件，接入资源构建，支持增量、离线与回退 | P1 | 计划 | [#38](https://github.com/AllinMC/allin-assets/issues/38) |
| FR-30 | Blockbench 桌面插件。登录后按仓库打开模型，优先恢复个人暂存，按原路径自动保存，在冲突或离线时保留未同步修改 | P1 | 计划 | [#35](https://github.com/AllinMC/allin-assets/issues/35) |

> 状态依次为 `计划`、`开发中`、`已交付@vX.Y.Z`。已合入、待验收的需求仍记为开发中。测试、相关实机验收和版本验收通过后，在发版时登记交付版本。单独关闭工单不会改变交付状态。

## 5. 非功能需求（NFR）

- 性能：API 响应 p95 < 200 ms（不含对象上传下载）；对象传输必须流式，内存不随文件大小增长。
- 正确性：对象内容以 sha256 校验，写入后不可变；提交与修订号的生成必须递增且不重复。
- 安全：租户隔离在服务端强制执行；密码与令牌只存哈希；管理端与用户端账号体系互不混用。
- 可维护：核心平台使用 TypeScript 与共享 zod 契约。两款插件在同一 monorepo 中分别构建、测试、标记版本和发布，技术边界见 [ADR-0012](adr/0012-monorepo-integrations.md)。
- 部署：单机单进程可运行（Bun 服务端 + bun:sqlite + 本地对象目录）；测试期可用 Cloudflare 临时隧道暴露。
- 兼容：用户端同一套 React SPA 同时支持浏览器与 Electron 壳（Electron 后置）。

## 6. 验收标准

### 6.1 通用（每个版本都要满足）

- 单元 / 集成测试全绿（`bun test`）；lint 通过（`bun run lint`）。
- 相关文档同步（ARCHITECTURE / API / CHANGELOG，必要时 ADR）。
- 老能力不回归（对应回归测试 + 冒烟）。
- 有实机 / 真实环境维度的验收项由用户确认通过（测试绿不替代能用）。

### 6.2 各版本验收目标

**[v0.1.0](https://github.com/AllinMC/allin-assets/milestone/1)（第一期 MVP）**

M8、M9、M10 依次安排管理端、构建消费和模型创作。三个实施里程碑都属于第一期。验收时同时核对版本下的工单和以下三个里程碑。

- 组织与准入。管理员可通过环境配置创建首个账号，或执行一次性引导。关闭公开注册时拒绝注册。跨组织访问按权限返回 403 或 404。
- 资产流转。用 CLI 登录、建组织和仓库、上传并发起审批，在 Web 评审和合并后用 CLI 检出。未批准不能合并，拒绝后可重新提交，合并失败时修订、目录、状态和审计一起回滚。检验历史、差异和独占锁。
- 存储与校验。本地和 S3 兼容驱动均可存取并校验对象。相同内容在同一组织去重，组织之间隔离。
- [工作台](specs/m7-workbench.md)。预览与轻编辑、跨端恢复、并发冲突、成品编排和历史归档均可复验。审批前原件和主线保持不变。
- [资源发行](specs/m7-asset-releases.md)。历史修订可重建，相同输入输出相同字节。版本不可覆盖，构建凭据仅下载授权仓库的发行包。旧 Gradle 脚本及单仓、多仓版本锁继续可用。

| 实施里程碑 | 验收结果 | 工作规格 |
|---|---|---|
| [M8 · 管理端与组织配额](https://github.com/AllinMC/allin-assets/milestone/4) | 平台管理员可独立登录，管理组织、成员角色、注册开关、默认与单组织配额，并核对审计。超限返回 `403 QUOTA_EXCEEDED`，放宽或设为不限后可恢复写入 | [FR-14、FR-27](specs/m8-admin.md) |
| [M9 · Gradle 构建插件](https://github.com/AllinMC/allin-assets/milestone/5) | 两种 DSL 均可按 ID 和版本应用插件。Forge、Fabric 实际产物与锁定资源一致，缓存、回退、冲突及损坏输入通过验证 | [FR-29](specs/m9-gradle-plugin.md) |
| [M10 · Blockbench 插件](https://github.com/AllinMC/allin-assets/milestone/6) | 在桌面客户端登录并编辑两种模型文件，Web 端可续编。断网、权限变化或版本冲突时保留本地编辑，不覆盖他人或新版本的草稿 | [FR-30](specs/m10-blockbench.md) |

**v0.2.0（第二期）**
- Electron 壳加载用户端 SPA，核心流程（浏览 / 审批 / 预览）可用。
- 第三方云盘（WebDAV / rclone）存储后端可存取对象。
- Git LFS 兼容端点：`git lfs` 客户端可 push / pull。
- 分支与合并可用；通知送达；用量统计报表可见。

**v0.3.0（第三期）**
- 标签 / 元数据 / 全文搜索可用。
- 桌面端自动更新可用。

> 版本验收在发版前用 `sdd-accept-phase` 走一遍；判据以本节为准。

## 7. 分期（路线）

- **第一期** 完成集中式资产管理，从组织准入、仓库存储、检出与审批，到工作台、管理端、模型创作和构建消费。
- **第二期** 扩展桌面壳与传输互通，支持云盘、Git LFS、分支与合并、通知与用量统计。
- **第三期** 改善规模化检索与桌面分发，支持标签、元数据、全文搜索和自动更新。

## 8. 术语表

- **租户 / 组织（org）**：多租户的边界，一个组织内有一批账号与仓库。
- **账号（account）**：用户身份；可属于多个组织，在组织内有角色。
- **角色（role）**：owner / admin / reviewer / artist，对应一组权限点。
- **仓库（repo）**：一个资产库，含路径树与修订历史。
- **对象（object / blob）**：按 sha256 寻址的内容块。
- **修订（revision）**：一次提交产生的不可变版本（每仓库自增编号）。
- **提交（commit）**：把工作副本的改动记录为一个修订。
- **工作副本（working copy）**：客户端本地目录 + `.aa/` 元数据。
- **审批单（submission）**：一次待审的提交单（含变更列表与状态）。
- **锁（lock）**：对路径的独占锁定（防止二进制被并发修改）。
- **配额（quota）**：管理端给组织分配的资源上限（单对象大小 / 容量空间），可设为无限。
- **平台配置（settings）**：管理端维护的全局设置（公开注册开关、默认组织配额）。
- **管理端（admin console）**：独立用户体系的平台管理界面。
