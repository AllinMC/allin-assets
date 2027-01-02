package top.wcpe.allinassets

import groovy.json.JsonSlurper
import org.gradle.api.DefaultTask
import org.gradle.api.GradleException
import org.gradle.api.file.DirectoryProperty
import org.gradle.api.file.RegularFileProperty
import org.gradle.api.provider.ListProperty
import org.gradle.api.provider.Property
import org.gradle.api.tasks.*
import org.gradle.work.DisableCachingByDefault
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.text.Normalizer
import java.util.HexFormat
import java.util.Locale
import java.util.zip.ZipFile

abstract class ReleaseInput {
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE)
    abstract val archive: RegularFileProperty
    @get:Input abstract val coordinate: Property<String>
    @get:Input abstract val digest: Property<String>
    @get:Input abstract val recipe: Property<String>
    @get:Input abstract val revision: Property<Long>
}

@DisableCachingByDefault(because = "Private resources use Gradle's dependency cache and local up-to-date checks")
abstract class SyncAllinAssets : DefaultTask() {
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE)
    abstract val lockFile: RegularFileProperty
    @get:Nested abstract val releases: ListProperty<ReleaseInput>
    @get:OutputDirectory abstract val targetDirectory: DirectoryProperty

    @TaskAction
    fun sync() {
        val output = targetDirectory.get().asFile.toPath()
        Files.createDirectories(output.parent)
        val stage = Files.createTempDirectory(output.parent, ".assets-")
        val paths = mutableSetOf<String>()
        try {
            val inputs = releases.get()
            val pins = ReleaseLock.read(lockFile.get().asFile)
            verify(inputs.size == pins.size, "锁文件已变更，请重新运行构建")
            for ((item, pin) in inputs.zip(pins)) {
                verify(item.coordinate.get() == pin.coordinate && item.digest.get() == pin.digest && item.recipe.get() == pin.recipe &&
                    item.revision.get() == pin.revision, "锁文件已变更，请重新运行构建")
                unpack(item.archive.get().asFile, pin, stage, paths)
            }
            replaceOutput(stage, output)
            logger.lifecycle("AllinAssets 已同步 {} 个仓库，{} 个资源", pins.size, paths.size)
        } finally {
            stage.toFile().deleteRecursively()
        }
    }
}

private fun replaceOutput(stage: Path, output: Path) {
    if (!Files.exists(output)) {
        Files.move(stage, output)
        return
    }
    val backup = stage.resolveSibling(stage.fileName.toString() + ".previous")
    Files.move(output, backup)
    try {
        Files.move(stage, output)
    } catch (error: Exception) {
        Files.move(backup, output)
        throw error
    }
    backup.toFile().deleteRecursively()
}

private fun verify(ok: Boolean, message: String) {
    if (!ok) throw GradleException("AllinAssets $message")
}

private fun hash(input: InputStream, size: Long, output: OutputStream? = null): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val bytes = ByteArray(65536)
    var remaining = size
    while (true) {
        val n = input.read(bytes)
        if (n < 0) break
        remaining -= n
        verify(remaining >= 0, "文件长度超出清单")
        digest.update(bytes, 0, n)
        output?.write(bytes, 0, n)
    }
    verify(remaining == 0L, "文件长度不符")
    return HexFormat.of().formatHex(digest.digest())
}

private fun relativePath(path: String, texture: Boolean): String {
    val key = Normalizer.normalize(path, Normalizer.Form.NFC).lowercase(Locale.ROOT)
    val parts = key.split('/')
    verify(path.length <= 1024 && path.none { it.isISOControl() || it in "\\:\"<>|*?" } &&
        parts.none { it.isEmpty() || it == "." || it == ".." || it.endsWith('.') || it.endsWith(' ') } &&
        parts.first() !in setOf("meta-inf", "web-inf") && !key.endsWith(".class"), "非法资源路径")
    if (texture) verify(path.matches(Regex("assets/[^/]+/textures/.+\\.png(\\.mcmeta)?")), "贴图包包含非贴图文件")
    return key
}

private const val INDEX = "META-INF/allin-assets.json"
private const val MAX_INDEX = 64 * 1024 * 1024

private fun unpack(file: File, pin: Pin, stage: Path, paths: MutableSet<String>) {
    verify(file.inputStream().use { hash(it, file.length()) } == pin.digest, "归档 SHA-256 与版本锁不符")
    val texture = pin.recipe == TEXTURES
    val byteLimit = if (texture) 32L shl 20 else 1L shl 30
    val fileLimit = if (texture) 4096 else 32768
    ZipFile(file).use { zip ->
        verify(zip.size() in 2..(fileLimit + 1), "归档文件数量无效")
        val entry = zip.getEntry(INDEX) ?: throw GradleException("AllinAssets 缺少发行清单")
        verify(entry.size in 1..MAX_INDEX.toLong(), "清单过大或为空")
        val index = try {
            zip.getInputStream(entry).use {
                val raw = it.readNBytes(entry.size.toInt()+1)
                verify(raw.size.toLong() == entry.size, "清单大小错误")
                JsonSlurper().parse(raw, "UTF-8") as Map<*, *>
            }
        } catch (_: Exception) {
            throw GradleException("AllinAssets 发行清单不可读")
        }
        // 旧配方的清单与修订号无关。携带发行信息的清单必须和锁文件一致。
        if ("revision" in index) verify(index["revision"].toString() == pin.revision.toString(), "修订不匹配")
        if ("version" in index) verify(index["version"] == pin.version, "版本不匹配")
        val rows = index["files"] as? List<*> ?: throw GradleException("AllinAssets 缺少文件列表")
        verify(index["recipe"] == pin.recipe && rows.size + 1 == zip.size(), "配方或清单条目数不符")
        val names = zip.entries().asSequence().map { it.name }.toSet()
        verify(names.size == zip.size(), "ZIP 中存在重复条目")
        var remaining = byteLimit
        for (value in rows) {
            val row = value as? Map<*, *> ?: throw GradleException("AllinAssets 无效的清单条目")
            val path = row["path"] as? String ?: throw GradleException("AllinAssets 缺少文件路径")
            val key = relativePath(path, texture)
            verify(paths.add(key), "资源路径冲突")
            val item = zip.getEntry(path) ?: throw GradleException("AllinAssets 归档缺少文件")
            val size = item.size
            verify(!item.isDirectory && item.name == path && size in 0..remaining &&
                row["size"] is Number && row["size"].toString() == size.toString(), "文件大小不符或超限")
            remaining -= size
            val target = stage.resolve(path)
            Files.createDirectories(target.parent)
            val actual = zip.getInputStream(item).use { input ->
                Files.newOutputStream(target, java.nio.file.StandardOpenOption.CREATE_NEW).use { hash(input, size, it) }
            }
            verify(actual == row["sha256"], "文件 SHA-256 不符")
        }
    }
}
