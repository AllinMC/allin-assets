package top.wcpe.allinassets

import org.gradle.api.GradleException
import java.io.File
import java.util.Properties

internal const val TEXTURES = "minecraft-textures-v1"
internal const val BUNDLE = "resource-bundle-v1"
internal val digestPattern = Regex("[0-9a-f]{64}")

internal data class Pin(
    val alias: String,
    val group: String,
    val artifact: String,
    val version: String,
    val revision: Long,
    val recipe: String,
    val digest: String,
) {
    val coordinate get() = "$group:$artifact:$version@zip"
    val credentialKey get() = if (alias.isEmpty()) "ALLIN_ASSETS_TOKEN" else "ALLIN_ASSETS_TOKEN_$alias"
    val repositoryPath get() = "/api/v1/orgs/${group.substringAfterLast('.')}/repos/$artifact/maven/"
}

internal object ReleaseLock {
    private const val PART = "(0|[1-9][0-9]*)"
    private val version = Regex("$PART\\.$PART\\.$PART")
    private val alias = Regex("[A-Z0-9_]+")
    private val group = Regex("top\\.wcpe\\.allinassets\\.[a-z0-9][a-z0-9-]{1,31}")
    private val artifact = Regex("[a-z0-9][a-z0-9-]{1,31}")

    fun read(file: File): List<Pin> {
        // Properties 默认静默覆盖同名字段。锁文件必须只有一种解释。
        val fields = object : Properties() {
            override fun put(key: Any, value: Any): Any? {
                valid(!containsKey(key))
                return super.put(key, value)
            }
        }
        try {
            file.inputStream().use { fields.load(it) }
        } catch (_: IllegalArgumentException) {
            throw GradleException("AllinAssets 版本锁编码无效")
        }
        val ids = (fields.remove("repositories") as String?)?.split(',')
        if (ids != null) valid(ids.isNotEmpty() && ids.all(alias::matches) && ids.distinct().size == ids.size)
        val pins = (ids ?: listOf("")).map { id ->
            val prefix = if (id.isEmpty()) "" else "$id."
            fun field(name: String): String = fields.remove(prefix + name) as? String
                ?: throw GradleException("AllinAssets 版本锁缺少 $name")
            val revision = field("revision")
            valid(revision.matches(Regex("[1-9][0-9]*")) && (revision.toLongOrNull() ?: 0L) in 1..9_007_199_254_740_991L)
            Pin(id, field("group"), field("artifact"), field("version"), revision.toLong(), field("recipe"), field("sha256")).also {
                valid(group.matches(it.group) && artifact.matches(it.artifact))
                valid(it.version.length <= 48 && version.matches(it.version))
                valid(it.recipe in setOf(TEXTURES, BUNDLE) && digestPattern.matches(it.digest))
            }
        }
        valid(fields.isEmpty() && pins.distinctBy { it.group to it.artifact }.size == pins.size)
        return pins
    }

    private fun valid(ok: Boolean) {
        if (!ok) throw GradleException("AllinAssets 版本锁无效，检查坐标、版本、修订、摘要与重复字段")
    }
}
