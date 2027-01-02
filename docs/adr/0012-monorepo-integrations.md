# ADR-0012 在同一仓库维护独立发布的宿主插件

## 状态

提议，随 FR-29 和 FR-30 评审。补充 [ADR-0001](0001-full-stack-typescript-bun.md) 的平台边界和 [ADR-0011](0011-repository-releases.md) 的构建消费方案。

## 背景

现有 Web 与 CLI 已经能导出版本锁，Web 提供可下载的 Gradle 脚本。模型制作需要在 Blockbench 中直接打开仓库文件，并与 Web 共享个人暂存。两项集成都依赖平台契约，但宿主、安装方式和发版节奏不同。

## 决策

两款插件与平台同仓维护，按宿主独立构建、测试、版本化和发布。日常开发与部署核心平台不要求安装 Gradle、JVM 或 Blockbench。

| 规划目录 | 工具链与产物 | 访问边界 |
|---|---|---|
| `integrations/gradle-plugin` | 独立 Kotlin/JVM Gradle 构建，发布插件实现与插件标记 | 使用仓库级只读凭据，只解析锁定的发行包 |
| `integrations/blockbench` | TypeScript 构建独立的 JavaScript 插件文件 | 使用成员身份，按权限读仓库和读写本人的私有暂存 |

宿主插件不得直接读写数据库或对象存储，也不依赖 `apps/*` 内部模块。TypeScript 插件可复用 `packages/*` 中与宿主无关的契约和请求逻辑。Gradle 插件用版本锁、清单和合成归档做兼容性验证。Kotlin 只用于 Gradle 宿主，服务端与现有应用沿用 TypeScript 和 Bun。

## 理由

同一个变更可以同时评审协议和消费样例，减少跨仓版本错配。独立发布允许升级插件而不强制用户同步升级服务端。

## 后果

插件发布时分别记录支持的宿主和服务端契约版本、升级与回退方式。旧脚本继续兼容。两套凭据不能互换，用户草稿和原始素材不能通过构建入口获取。各自的测试见 [M9](../specs/m9-gradle-plugin.md) 与 [M10](../specs/m10-blockbench.md)。

## 备选方案

独立仓库会增加协调协议与用例的成本。把两项能力随 Web 一起交付会让插件升级依赖平台发版，也无法验证宿主安装流程。
