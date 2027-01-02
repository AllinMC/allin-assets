package top.wcpe.allinassets

import org.gradle.api.GradleException
import org.gradle.api.Plugin
import org.gradle.api.Project
import org.gradle.api.artifacts.dsl.RepositoryHandler
import org.gradle.api.credentials.HttpHeaderCredentials
import org.gradle.api.file.RegularFileProperty
import org.gradle.api.initialization.Settings
import org.gradle.api.provider.Property
import org.gradle.api.provider.ProviderFactory
import org.gradle.api.tasks.SourceSetContainer
import org.gradle.authentication.http.HttpHeaderAuthentication
import java.io.File
import java.net.URI

abstract class AllinAssetsExtension {
    abstract val lockFile: RegularFileProperty
    abstract val attachToMain: Property<Boolean>
    abstract val repositoriesFromSettings: Property<Boolean>
}

class AllinAssetsPlugin : Plugin<Project> {
    override fun apply(project: Project) {
        val extension = project.extensions.create("allinAssets", AllinAssetsExtension::class.java)
        extension.lockFile.convention(project.layout.projectDirectory.file("allin-assets.properties"))
        extension.attachToMain.convention(true)
        extension.repositoriesFromSettings.convention(false)
        val sync = project.tasks.register("syncAllinAssets", SyncAllinAssets::class.java) { task ->
            task.group = "build"
            task.description = "校验并同步锁定的 AllinAssets 资源"
            task.lockFile.set(extension.lockFile)
            task.targetDirectory.set(project.layout.buildDirectory.dir("generated/allin-assets"))
        }

        // 等消费模块设置锁文件和资源集后再注册坐标，归档由 Gradle 在任务需要时解析。
        project.afterEvaluate {
            extension.lockFile.finalizeValue()
            if (extension.attachToMain.get()) project.pluginManager.withPlugin("java") {
                project.extensions.getByType(SourceSetContainer::class.java).named("main") { it.resources.srcDir(sync) }
            }
            val lock = extension.lockFile.get().asFile
            if (!lock.isFile) return@afterEvaluate
            val pins = ReleaseLock.read(lock)
            val offline = project.gradle.startParameter.isOffline
            val centralized = extension.repositoriesFromSettings.get()
            val configured = project.providers.environmentVariable("ALLIN_ASSETS_URL").isPresent
            if (!centralized && configured) {
                registerRepositories(project.repositories, project.providers, pins, offline)
            }
            for (pin in pins) {
                val dependency = project.dependencies.create(pin.coordinate)
                val files = project.configurations.detachedConfiguration(dependency)
                files.isTransitive = false
                // 不要让缺失的密钥导致匿名请求或回退到其他仓库。
                val missing = when {
                    !configured -> "ALLIN_ASSETS_URL"
                    !offline && !project.providers.environmentVariable(pin.credentialKey).isPresent -> pin.credentialKey
                    else -> null
                }
                if (missing != null) {
                    files.incoming.beforeResolve { throw GradleException("缺少 $missing") }
                }
                val input = project.objects.newInstance(ReleaseInput::class.java)
                input.archive.set(project.layout.file(files.elements.map { it.single().asFile }))
                input.coordinate.set(pin.coordinate)
                input.digest.set(pin.digest)
                input.recipe.set(pin.recipe)
                input.revision.set(pin.revision)
                sync.configure { it.releases.add(input) }
            }
        }
    }
}

class AllinAssetsSettingsPlugin : Plugin<Settings> {
    override fun apply(settings: Settings) {
        settings.extensions.add("allinAssetsRepositories", AllinAssetsRepositories(settings))
    }
}

class AllinAssetsRepositories internal constructor(private val settings: Settings) {
    fun fromLock(file: File) {
        registerRepositories(settings.dependencyResolutionManagement.repositories,
            settings.providers, ReleaseLock.read(file), settings.gradle.startParameter.isOffline)
    }
}

private fun registerRepositories(repositories: RepositoryHandler, providers: ProviderFactory, pins: List<Pin>, offline: Boolean) {
    val endpoint = try {
        URI(providers.environmentVariable("ALLIN_ASSETS_URL").orNull ?: throw GradleException("缺少 ALLIN_ASSETS_URL"))
    } catch (_: java.net.URISyntaxException) {
        throw GradleException("AllinAssets 服务地址格式无效")
    }
    val local = endpoint.scheme == "http" && endpoint.host in setOf("localhost", "127.0.0.1", "[::1]")
    if ((!local && endpoint.scheme != "https") || endpoint.host.isNullOrEmpty() ||
        endpoint.rawUserInfo != null || endpoint.rawQuery != null || endpoint.rawFragment != null ||
        endpoint.rawPath !in setOf("", "/")) {
        throw GradleException("AllinAssets 只接受 HTTPS 服务根地址或本机回环地址")
    }
    for (pin in pins) {
        val secret = if (offline) null else providers.environmentVariable(pin.credentialKey).orNull
        if (secret != null && !secret.matches(Regex("aar_[A-Za-z0-9_-]+"))) {
            throw GradleException("AllinAssets 需要仓库只读构建密钥")
        }
        repositories.exclusiveContent { scope ->
            scope.forRepository {
                repositories.maven { repo ->
                    repo.name = "AllinAssets_" + pin.group.substringAfterLast('.') + "_" + pin.artifact
                    repo.url = endpoint.resolve(pin.repositoryPath)
                    repo.isAllowInsecureProtocol = local
                    repo.metadataSources { it.artifact() }
                    if (secret != null) {
                        repo.credentials(HttpHeaderCredentials::class.java) { credentials ->
                            credentials.name = "Authorization"
                            credentials.value = "Bearer $secret"
                        }
                        repo.authentication { it.create("header", HttpHeaderAuthentication::class.java) }
                    }
                }
            }
            scope.filter { it.includeModule(pin.group, pin.artifact) }
        }
    }
}
