# M7 贴图发行与下游构建

对应 FR-28。复用用户工作台的仓库、审批和修订记录。

## 使用步骤

1. 将运行文件放在 `assets/<namespace>/textures/` 下。保留相对目录，文件名使用小写字母、数字、点、下划线和连字符。可编辑源文件保留在该目录以外。
2. 在工作台提交素材，由有权人员审核、合并。审批中或被退回的文件无法作为修订发行。
3. 在仓库首页点「资源发行」，选择「新建发行」，填入三段式版本号并选择修订。核对文件列表，确认发行。版本一旦使用便不可覆盖。
4. 构建维护者从版本行复制锁文件。组织管理员通过「构建密钥」给每个构建环境分配独立令牌，存入 CI 密钥服务。构建只需要令牌和服务地址，游戏端不需要账号。
5. 升级时单独评审锁文件变更。回退时恢复历史锁，重新构建并校验内容。

命令行也可操作。下例的仓库、版本与修订需替换为实际值。

```sh
aa release publish allingame/allingame-native-assets 1.0.0 1
aa release list allingame/allingame-native-assets
aa release lock allingame/allingame-native-assets 1.0.0
```

CLI 使用个人身份。环境变量 `AA_SERVER`、`AA_TOKEN` 仅在本机或密钥服务中设置。构建令牌仅用于读取版本 ZIP。

## 发行规则

- 配方 `minecraft-textures-v1` 仅选择 `assets/<namespace>/textures/` 中的 PNG 与配套 `.png.mcmeta`。未知扩展名、孤立元数据、空内容、无效路径、摘要不符或对象缺失都会阻止发行。服务端检查 PNG 文件头，消费端负责解码及尺寸校验。
- 当前为小型贴图包设计。单次最多 4096 个文件，文件合计最多 32 MiB，路径最长 255 字符。按路径排序，ZIP 使用固定日期和存储模式，内含 `META-INF/allin-assets.json`。清单列出配方及每项的 path、size、sha256。版本号和操作者不进入归档。
- 发行后保留原始修订与发行摘要。相同内容重发为新版本时可复用对象。并发抢占同一版本仅一人成功。上传阶段与发行记录分开，失败时可能存在未被发行记录引用的已入库对象，仍计入配额。
- 读者可以查看发行记录。reviewer、admin、owner 可以发布。只有 admin、owner 可以签发、查看列表或撤销机器令牌，期限为 1 至 90 天。

## 验收

用 `bun test` 核对事务中断后重试、固定修订、配额、损坏对象、并发发行、越权、令牌过期和撤销、CLI 版本锁。按导出清单逐项比对客户端 JAR，并核实不同版本之间的回退结果。

## 接入 Gradle

普通 Java 模块可直接使用 Gradle 的 Maven ZIP 解析、依赖缓存与资源任务。一个模块对应一个发行包。脚本可在仓库中评审和锁定，不需要发布插件，也不在构建时执行远程脚本。若有多个仓库、跨模块共享配置或统一管理 settings 仓库的需求，再考虑独立插件。

1. 在「资源发行」点击要使用的版本，核对修订和 SHA-256。点击「接入 Gradle」，将 [allin-assets.gradle](../../apps/app/src/lib/allin-assets.gradle) 和 `allin-assets.properties` 放在 Java 模块构建文件旁，审阅后随代码提交。
2. 启用 Java 插件后添加一行。Kotlin DSL 用 `apply(from = "allin-assets.gradle")`，Groovy 用 `apply from: "allin-assets.gradle"`。脚本需要允许项目级仓库，使用 settings 集中管理仓库的项目需把同一专属仓库配置放到 settings。AllinGame 已有两个加载器共用的接入，只需替换 `core/client-resources/standalone-assets.properties`，保留现有的尺寸和清单校验。
3. 设置环境变量 `ALLIN_ASSETS_URL` 为可信的 HTTPS 服务根地址。本机可用 HTTP 回环地址。CI 密钥管理服务注入 `ALLIN_ASSETS_TOKEN`，值为仓库构建密钥。仅向受信任的构建提供凭据。复制的 ZIP 链接仍需授权，链接本身不含任何凭据。
4. 运行 `./gradlew syncAllinAssets jar`。多模块项目请加上模块路径。同步任务核对 ZIP 的 SHA-256，覆盖生成目录里的旧贴图。Java 资源任务会自动依赖同步任务，只将 PNG 和配套元数据加入 JAR，原有资源目录保持不变。请避免两边出现同名文件。
5. 验证过的固定版本可保留相同服务根地址并使用 `--offline` 重建。版本锁缺失、摘要不一致或首次下载失败都会停止构建。下载缓存及已交付的 JAR 不会随密钥撤销而消失。

### 密钥轮换

为新环境创建独立名称的密钥，复制到对应机密后点「已保存密钥」。密钥只在创建窗口内可显示。轮换时先将新密钥配置进 CI，用独立缓存构建一次，确认页面显示该密钥的最近请求版本、构建已通过校验，再撤销旧密钥。列表每 30 秒刷新一次，也可手动刷新。没有请求记录时先排查本机缓存、服务地址和凭据。
