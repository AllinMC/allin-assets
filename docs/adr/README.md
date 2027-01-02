# 架构决策记录（ADR）

记录本项目的重大架构决策：背景、决策、理由、后果与被否的备选。每条决策一页，便于后来者理解"为什么是这样"。

| 编号 | 决策 | 状态 |
|---|---|---|
| [0001](0001-full-stack-typescript-bun.md) | 采用全栈 TypeScript 与 Bun 运行时 | 已接受 |
| [0002](0002-centralized-versioning.md) | 集中式版本模型（服务端唯一真源） | 已接受 |
| [0003](0003-content-addressed-object-storage.md) | 内容寻址对象存储与可插拔存储后端 | 已接受 |
| [0004](0004-multi-tenant-org-and-admin.md) | 以组织为租户边界、管理端独立用户体系 | 已接受 |
| [0005](0005-shadcn-ui-component-library.md) | 统一组件库 shadcn/ui + Tailwind CSS | 已接受 |
| [0006](0006-shared-spa-web-electron.md) | 用户端 Web 与 Electron 共用同一套 SPA | 已接受 |
| [0007](0007-submission-approval-workflow.md) | 提交入主线经由审批单（submission） | 已接受 |
| [0008](0008-admin-managed-quota-and-settings.md) | 平台配置、组织配额与组织用户管理由管理端统一管控 | 已接受 |
| [0009](0009-admin-bootstrap.md) | 管理员引导：环境变量首建 + 管理端一次性引导 | 已接受 |
| [0010](0010-p1-permission-granularity-org-level.md) | P1 权限粒度为组织级（不做仓库级 ACL） | 已接受 |
| [0011](0011-repository-releases.md) | 将资产修订转换为可复现的发行包，隔离构建下载权限 | 提议 |
| [0012](0012-monorepo-integrations.md) | 同仓维护 Gradle 和 Blockbench 插件，按宿主独立构建与发布 | 提议 |

> 模板：状态 / 背景 / 决策 / 理由 / 后果 / 备选方案。

> **别慌通读**：ADR 有意稀少（只为重大决策写），理解现状看 [`../ARCHITECTURE.md`](../ARCHITECTURE.md)，ADR 只按需查"为什么"；被取代的归档不打扰，当前架构 = 未取代的活跃集。增长过快是滥写信号——日常变更归 PRD 状态列 + CHANGELOG。
