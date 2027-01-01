# M7 通用资源发行与多仓库构建

对应 FR-28。复用用户工作台的仓库、审批和修订记录。

## 使用步骤

1. 任意目录可使用自定义规则。使用 Minecraft 贴图预设时，将运行文件放在 `assets/<namespace>/textures/` 下。保留相对目录，文件名使用小写字母、数字、点、下划线和连字符。可编辑源文件保留在该目录以外。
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

## 自定义资源

在「新建发行」中选择「自定义资源」，填写一条或多条规则。每条规则都在同一已合并修订中独立选择文件，先匹配包含条件，再移除排除项，最后把剩余文件相对来源目录的路径拼到包内目录后。界面显示实际输出路径和来源、总大小、命中与排除数量，支持按路径搜索。历史版本「查看打包规则」可以复制规则 JSON，新建发行默认沿用最近一次的规则。

来源目录和包内目录均用相对路径，空字符串代表根目录。使用正斜杠分段，匹配区分大小写。`*` 匹配单段内任意字符，`?` 匹配单个字符，独占一段的 `**` 匹配零层或多层目录。界面用英文逗号分隔多项。每条规则至少命中一项，任一文件写入同一目标两次、文件和目录重名，或大小写及 Unicode NFC 归一化后冲突都会阻止发行。禁止绝对路径、越界、控制字符、归档保留区 META-INF、WEB-INF 和 Java 类文件。选择全目录时请核对预览和项目授权，主动排除草稿、凭据与内部文件。

以下示例可存为 `rules.json`。音效与模型可分仓库独立发版，此处演示同一仓库中两条规则。

```json
[
  {
    "from": "art",
    "to": "assets/game/models",
    "include": ["**/*.bbmodel", "**/*.json", "**/*.png"],
    "exclude": ["drafts/**", "**/wip/**"]
  },
  {
    "from": "audio",
    "to": "assets/game",
    "include": ["sounds/**/*.ogg", "sounds.json"],
    "exclude": []
  }
]
```

```sh
aa release publish studio/art 2.0.0 5 --rules rules.json
aa release lock-many studio/art@2.0.0 studio/fonts@1.1.0 > allin-assets.properties
```

通用包 `resource-bundle-v1` 允许模型、贴图、动画、音频、字体、特效、语言文件及自定义二进制等任意资源格式。面向原始字节，校验对象大小与摘要，不转换格式、不自动改写资源内引用或自动补齐缺失依赖。每次最多 32 条规则，各自最多 64 个包含和 64 个排除条件，输出最多 32768 个文件、合计 1 GiB，另受组织配额限制。逐文件读取源对象，流式生成固定顺序、固定时间戳的 ZIP，暂存到本机并计算摘要。清单只记录配方与输出文件，规则存入发行记录。老的贴图配方和锁文件保持兼容。

## 多仓库构建

「接入 Gradle → 添加其他仓库」可在同组织选择多个仓库并分别指定历史版本。「全选最近发行」仅在点击时选定版本，后续构建始终使用锁文件中的精确版本。跨组织可使用同一服务上的 `aa release lock-many`。每个坐标只能出现一次。

- 单仓库原锁使用 `ALLIN_ASSETS_TOKEN`。多仓库锁的 `repositories` 列出别名，属性采用 `别名.group`、`别名.version` 等形式。按界面给出的名字为每个仓库注入 `ALLIN_ASSETS_TOKEN_<别名>`。例为 `ALLIN_ASSETS_TOKEN_STUDIO__ART` 和 `ALLIN_ASSETS_TOKEN_STUDIO__FONTS`。只向该仓库的 Maven 路径传送其密钥。
- 同步任务先校验全部 ZIP 和清单内的逐文件大小、SHA-256、相对路径与冲突，再同步到生成目录。两个仓库同路径即失败，即使内容相同也必须明确归属。换锁移除的文件在成功同步时清理。
- 使用 settings 集中注册仓库的工程，应为每个坐标注册专属 Maven 仓库，并在应用脚本前设 `extra["allinAssetsSettingsRepositories"] = true`。需要手动选择资源集时再设 `extra["allinAssetsAttachToMain"] = false`，将 `syncAllinAssets` 任务输出接入目标资源处理任务。两个选项默认均关闭。

## 贴图预设与通用权限

- 配方 `minecraft-textures-v1` 仅选择 `assets/<namespace>/textures/` 中的 PNG 与配套 `.png.mcmeta`。未知扩展名、孤立元数据、空内容、无效路径、摘要不符或对象缺失都会阻止发行。服务端检查 PNG 文件头，消费端负责解码及尺寸校验。
- 当前为小型贴图包设计。单次最多 4096 个文件，文件合计最多 32 MiB，路径最长 255 字符。按路径排序，ZIP 使用固定日期和存储模式，内含 `META-INF/allin-assets.json`。清单列出配方及每项的 path、size、sha256。版本号和操作者不进入归档。
- 发行后保留原始修订与发行摘要。相同内容重发为新版本时可复用对象。并发抢占同一版本仅一人成功。上传阶段与发行记录分开，失败时可能存在未被发行记录引用的已入库对象，仍计入配额。
- 读者可以查看发行记录。reviewer、admin、owner 可以发布。只有 admin、owner 可以签发、查看列表或撤销机器令牌，期限为 1 至 90 天。

## 验收

用 `bun test` 核对事务中断后重试、固定修订、配额、损坏对象、并发发行、越权、令牌过期和撤销、CLI 版本锁。按导出清单逐项比对客户端 JAR，并核实不同版本之间的回退结果。

## 接入 Gradle

普通 Java 模块可直接使用 Gradle 的 Maven ZIP 解析、依赖缓存与资源任务。一个模块可以消费多个锁定版本的仓库。脚本可在仓库中评审和锁定，不需要发布插件，也不在构建时执行远程脚本。

1. 在「资源发行」点击要使用的版本，核对修订和 SHA-256。点击「接入 Gradle」，将 [allin-assets.gradle](../../apps/app/src/lib/allin-assets.gradle) 和 `allin-assets.properties` 放在 Java 模块构建文件旁，审阅后随代码提交。
2. 启用 Java 插件后添加一行。Kotlin DSL 用 `apply(from = "allin-assets.gradle")`，Groovy 用 `apply from: "allin-assets.gradle"`。脚本需要允许项目级仓库，使用 settings 集中管理仓库的项目需把同一专属仓库配置放到 settings。AllinGame 保留 `standalone-assets.properties` 对十张立绘的专用检查，额外资源使用 `allin-assets.properties` 多仓库锁。
3. 设置环境变量 `ALLIN_ASSETS_URL` 为可信的 HTTPS 服务根地址。本机可用 HTTP 回环地址。CI 密钥管理服务注入 `ALLIN_ASSETS_TOKEN`，值为仓库构建密钥。多仓库按上文分别设置。仅向受信任的构建提供凭据。复制的 ZIP 链接仍需授权，链接本身不含任何凭据。
4. 运行 `./gradlew syncAllinAssets jar`。多模块项目请加上模块路径。同步任务核对 ZIP 的 SHA-256，更新生成目录里的资源。Java 资源任务会自动依赖同步任务，只将 PNG 和配套元数据加入 JAR，原有资源目录保持不变。请避免两边出现同名文件。
5. 验证过的固定版本可保留相同服务根地址并使用 `--offline` 重建。版本锁缺失、摘要不一致或首次下载失败都会停止构建。下载缓存及已交付的 JAR 不会随密钥撤销而消失。

### 密钥轮换

为新环境创建独立名称的密钥，复制到对应机密后点「已保存密钥」。密钥只在创建窗口内可显示。轮换时先将新密钥配置进 CI，用独立缓存构建一次，确认页面显示该密钥的最近请求版本、构建已通过校验，再撤销旧密钥。列表每 30 秒刷新一次，也可手动刷新。没有请求记录时先排查本机缓存、服务地址和凭据。
