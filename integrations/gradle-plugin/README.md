# AllinAssets Gradle 插件

从 Web 或 CLI 导出的 `allin-assets.properties` 解析已发行的 Maven ZIP。构建只使用仓库级只读密钥。插件通过 Java 资源任务接入 JAR，不修改源码目录。

## 构建与安装

使用 JDK 21、Gradle 8.14.9 在当前目录验证并生成文件型 Maven 仓库。插件的目标字节码为 Java 17。

```sh
gradle check publishAllPublicationsToStagingRepository
```

产物位于 `build/repository/`，含实现 JAR、源码、POM 和两个插件标记。可以复制整份仓库到受控的 Maven 服务或本机目录。没有向公共插件门户发布。消费工程的 `settings.gradle.kts` 在原有 `pluginManagement.repositories` 中加入这份仓库。下例将其放在消费项目旁的 `plugin-repository` 目录。

```kotlin
pluginManagement {
    repositories {
        maven { url = uri("../plugin-repository") }
        gradlePluginPortal()
    }
}
```

插件分发地址与资源下载地址分开配置。前者解析插件和标记，后者通过 `ALLIN_ASSETS_URL` 指定。构建凭据只用于后者。

## 方式一 · 模块声明仓库

将版本锁放在应用插件的模块根目录。Kotlin DSL 示例使用 `build.gradle.kts`。

```kotlin
plugins {
    java
    id("top.wcpe.allinassets") version "0.1.0"
}
```

Groovy 示例使用 `build.gradle`。

```groovy
plugins {
    id 'java'
    id 'top.wcpe.allinassets' version '0.1.0'
}
```

## 方式二 · 集中声明仓库

如果项目禁止模块自行添加仓库，在根 `settings.gradle.kts` 的 `pluginManagement` 之后声明配套插件。在多模块工程中将路径改为实际的锁文件路径。每个坐标只注册一次。

```kotlin
plugins {
    id("top.wcpe.allinassets.settings") version "0.1.0"
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
}
allinAssetsRepositories.fromLock(file("allin-assets.properties"))
```

在对应模块的 `build.gradle.kts` 应用同一实现包中的项目插件。项目已手工注册等价的专属 Maven 仓库时也可使用此配置。

```kotlin
plugins {
    java
    id("top.wcpe.allinassets")
}
allinAssets {
    repositoriesFromSettings.set(true)
}
```

## 定制资源集

默认将 `syncAllinAssets` 的输出 `build/generated/allin-assets` 接入 `main`。只有某个发行变体需要资源时，可关闭自动接入并从任务取输出。下面的任务名和锁路径按消费项目调整。

```kotlin
allinAssets {
    lockFile.set(layout.projectDirectory.file("locks/client.properties"))
    attachToMain.set(false)
}
val syncedAssets = tasks.named("syncAllinAssets")
tasks.named<ProcessResources>("processStandaloneResources") {
    from(syncedAssets)
    duplicatesStrategy = DuplicatesStrategy.FAIL
}
```

## 版本锁与密钥

- 在工作台选择发行版本并下载锁文件，或通过 CLI 的 `release lock`、`release lock-many` 生成。格式见[协议](../../packages/protocol/src/release/index.ts)与[发行规格](../../docs/specs/m7-asset-releases.md)。只提交版本锁。每个模块可以组合不同仓库，每个坐标只能出现一次。
- 设置可信的 HTTPS 服务根地址 `ALLIN_ASSETS_URL`。仅本机回环地址允许 HTTP。单仓使用 `ALLIN_ASSETS_TOKEN`。多仓按锁中的别名分别提供 `ALLIN_ASSETS_TOKEN_<别名>`，不回退到公共密钥。不要把密钥作为命令行参数、Gradle 属性、锁文件字段或项目文件提交。
- 坐标只允许固定三段版本。插件校验正整数修订号、配方、整个归档的 SHA-256、清单和每个文件的路径、大小及 SHA-256。原有清单仅包含配方和文件信息，修订号来自发行锁。复核修订来源时应对照服务端的发行记录。清单若自带版本或修订，两者必须与锁一致。
- 只消费仓库发行包。跨仓成品的下载、用户暂存和源稿读取仍由工作台处理。跨仓路径冲突、摘要错误、非法条目和超限归档均中止同步，校验全部成功后才替换生成目录。

## 缓存、离线与回退

首次在线运行 `./gradlew syncAllinAssets jar`。Gradle 通过依赖缓存复用 ZIP，任务输入包括锁文件和每个归档。未变化时同步任务可为 `UP-TO-DATE`。使用 `--configuration-cache` 时按受信任构建环境管理缓存，不要将含私有资源的工作目录或缓存分享给未授权项目。

保持服务地址和锁文件不变，可用 `./gradlew --offline clean jar` 在无密钥环境验证缓存。缺失的版本会失败。撤销密钥会阻止新的下载，无法撤回已经下载的副本。需要复验授权时请用隔离的空依赖缓存。插件默认不把同步任务的私有输出放入共享构建缓存。

迁移时移除原有 `apply(from = "allin-assets.gradle")` 或等价 Groovy 语句，保留版本锁和环境变量。切回脚本时移除对应插件和扩展配置，恢复原仓库配置和脚本。资源回退只需还原已审核过的版本锁后重新构建。
