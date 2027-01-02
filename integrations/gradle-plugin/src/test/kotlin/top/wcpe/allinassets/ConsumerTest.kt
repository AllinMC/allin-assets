package top.wcpe.allinassets

import com.sun.net.httpserver.HttpServer
import groovy.json.JsonOutput
import org.gradle.testkit.runner.GradleRunner
import org.gradle.testkit.runner.TaskOutcome
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.InetSocketAddress
import java.security.MessageDigest
import java.util.HexFormat
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream

private fun digest(bytes: ByteArray) =
    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))

private fun bundle(path: String, content: String, badFile: Boolean = false): ByteArray {
    val data = content.toByteArray()
    val row = mapOf("path" to path, "size" to data.size, "sha256" to if (badFile) "0".repeat(64) else digest(data))
    val manifest = JsonOutput.toJson(mapOf("recipe" to BUNDLE, "files" to listOf(row)))
    val bytes = ByteArrayOutputStream()
    ZipOutputStream(bytes).use { zip ->
        for ((name, value) in mapOf(INDEX_NAME to manifest.toByteArray(), path to data)) {
            zip.putNextEntry(ZipEntry(name))
            zip.write(value)
            zip.closeEntry()
        }
    }
    return bytes.toByteArray()
}

private const val INDEX_NAME = "META-INF/allin-assets.json"

class ConsumerTest {
    @TempDir lateinit var root: File
    private val lock get() = root.resolve("allin-assets.properties")
    private val output get() = root.resolve("build/generated/allin-assets")
    private val requests = AtomicInteger()
    private val denied = AtomicInteger()
    private val probes = ConcurrentHashMap.newKeySet<String>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private val key = listOf("models", "sounds").associateWith { "aar_" + UUID.randomUUID() }
    private val files = ConcurrentHashMap<String, Pair<String, ByteArray>>()
    private val repository = File(System.getProperty("plugin.repository")).toURI()
    private val pluginVersion = System.getProperty("plugin.version")

    init {
        server.createContext("/") { exchange ->
            exchange.use {
                requests.incrementAndGet()
                val path = it.requestURI.path
                val checksum = path.endsWith(".zip.sha1")
                val item = files[path.removeSuffix(".sha1")]
                if (item == null) probes.add(path.substringAfterLast('.'))
                if (item == null || it.requestHeaders.getFirst("Authorization") != "Bearer " + key[item.first]) {
                    denied.incrementAndGet()
                    it.sendResponseHeaders(404, -1)
                } else if (checksum) {
                    // Gradle 会额外探测 Maven 的校验文件。真实服务也只提供 ZIP。
                    probes.add("sha1")
                    it.sendResponseHeaders(404, -1)
                } else {
                    val bytes = item.second
                    it.responseHeaders.set("Content-Length", bytes.size.toString())
                    if (it.requestMethod == "HEAD") it.sendResponseHeaders(200, -1)
                    else {
                        it.sendResponseHeaders(200, bytes.size.toLong())
                        it.responseBody.write(bytes)
                    }
                }
            }
        }
        server.start()
    }

    @AfterEach fun stop() = server.stop(0)

    private fun release(module: String, version: String, bytes: ByteArray, alias: String = ""): String {
        val base = "/api/v1/orgs/demo/repos/$module/maven/top/wcpe/allinassets/demo"
        files["$base/$module/$version/$module-$version.zip"] = module to bytes
        return listOf("group=top.wcpe.allinassets.demo", "artifact=$module", "version=$version",
            "revision=1", "recipe=$BUNDLE", "sha256=${digest(bytes)}").joinToString("\n", postfix = "\n") { alias + it }
    }

    private fun build(vararg args: String, fail: Boolean = false, swap: Boolean = false, noKey: Boolean = false) =
        GradleRunner.create().withProjectDir(root).withArguments(*args, "--max-workers=2", "--stacktrace")
            .withEnvironment(System.getenv().filterKeys { !it.startsWith("ALLIN_ASSETS_") } + buildMap {
                put("ALLIN_ASSETS_URL", "http://127.0.0.1:${server.address.port}")
                if ("--offline" !in args && !noKey) {
                    put("ALLIN_ASSETS_TOKEN", key.getValue(if (swap) "sounds" else "models"))
                    put("ALLIN_ASSETS_TOKEN_A", key.getValue(if (swap) "sounds" else "models"))
                    put("ALLIN_ASSETS_TOKEN_B", key.getValue("sounds"))
                }
            }).let { if (fail) it.buildAndFail() else it.build() }.also { result ->
                assertTrue(key.values.none { result.output.contains(it) })
            }

    @Test fun `lock validation never echoes secret values`() {
        val valid = release("models", "1.0.0", bundle("ok", "valid"))
        for (bad in listOf(
            valid + "version=1.0.0\n",
            valid.replace("revision=1", "revision=0"),
            valid.replace("revision=1", "revision=9007199254740992"),
            valid.replace("version=1.0.0", "version=latest.release"),
            valid + "token=" + key.getValue("models"),
            valid.replace("group=top.wcpe.allinassets.demo", "group=other.group"),
            "repositories=A,A\n" + valid
        )) {
            lock.writeText(bad)
            val error = assertThrows(org.gradle.api.GradleException::class.java) { ReleaseLock.read(lock) }
            assertFalse(error.message.orEmpty().contains(key.getValue("models")))
        }
    }

    @Test fun `no unauthenticated download when a key is absent`() {
        groovy()
        lock.writeText(release("models", "1.0.0", bundle("art/model.json", "file")))
        build("help", noKey = true)
        val result = build("jar", fail = true, noKey = true)
        assertTrue(result.output.contains("ALLIN_ASSETS_TOKEN"))
        assertEquals(0, requests.get())
    }

    private fun groovy() {
        root.resolve("settings.gradle").writeText("""
            pluginManagement { repositories { maven { url = uri('$repository') } } }
            rootProject.name = 'sample'
        """.trimIndent())
        root.resolve("build.gradle").writeText("""
            plugins {
                id 'top.wcpe.allinassets' version '$pluginVersion'
                id 'java'
            }
        """.trimIndent())
    }

    @Test fun `Groovy resolves markers and uses incremental and offline caches`() {
        groovy()
        val v1 = release("models", "1.0.0", bundle("a/one.json", "first"))
        lock.writeText(v1)
        build("jar", "--configuration-cache")
        assertEquals("first", output.resolve("a/one.json").readText())
        val fetched = requests.get()
        assertTrue(fetched > 0)
        val again = build("jar", "--configuration-cache")
        assertEquals(TaskOutcome.UP_TO_DATE, again.task(":syncAllinAssets")?.outcome)
        assertTrue(again.output.contains("Reusing configuration cache"))
        build("clean", "jar", "--offline")
        assertEquals(fetched, requests.get())
        lock.writeText(release("models", "2.0.0", bundle("b/other.txt", "second")))
        build("jar", "--offline", fail = true)
        assertEquals(fetched, requests.get())
        build("jar")
        assertFalse(output.resolve("a/one.json").exists())
        lock.writeText(v1)
        build("jar", "--offline")
        assertFalse(output.resolve("b/other.txt").exists())
        assertEquals("first", output.resolve("a/one.json").readText())
    }

    @Test fun `Kotlin settings isolate concurrent coordinates and allow manual source wiring`() {
        lock.writeText("repositories=A,B\n" +
            release("models", "1.0.0", bundle("models/miner.json", "model"), "A.") +
            release("sounds", "1.0.0", bundle("audio/step.ogg", "sound"), "B."))
        root.resolve("settings.gradle.kts").writeText("""
            pluginManagement { repositories { maven { url = uri("$repository") } } }
            plugins { id("top.wcpe.allinassets.settings") version "$pluginVersion" }
            rootProject.name = "sample"
            dependencyResolutionManagement.repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
            allinAssetsRepositories.fromLock(file("allin-assets.properties"))
        """.trimIndent())
        root.resolve("build.gradle.kts").writeText("""
            plugins { java; id("top.wcpe.allinassets") }
            allinAssets {
                repositoriesFromSettings.set(true)
                attachToMain.set(false)
            }
            tasks.jar { from(tasks.named("syncAllinAssets")) }
        """.trimIndent())
        build("jar", "--configuration-cache")
        ZipFile(root.resolve("build/libs/sample.jar")).use { zip ->
            assertNotNull(zip.getEntry("models/miner.json"))
            assertNotNull(zip.getEntry("audio/step.ogg"))
            assertNull(zip.getEntry(INDEX_NAME))
            assertNull(zip.getEntry("allin-assets.properties"))
        }
        assertFalse(root.resolve("build/resources/main/audio/step.ogg").exists())
        assertEquals(0, denied.get(), "Probe types: $probes")
        lock.writeText(lock.readText().substringBefore("B.group=") +
            release("sounds", "2.0.0", bundle("MODELS/Miner.json", "conflict"), "B."))
        assertTrue(build("jar", fail = true).output.contains("资源路径冲突"))
        assertEquals("sound", output.resolve("audio/step.ogg").readText())
    }

    @Test fun `invalid releases cannot destroy the last good directory`() {
        groovy()
        val pin = release("models", "1.0.0", bundle("good/file", "original"))
        lock.writeText(pin)
        build("syncAllinAssets")
        val invalid = listOf(
            pin.replace(Regex("sha256=.*"),"sha256=" + "0".repeat(64)),
            release("models", "2.0.0", bundle("bad", "bad", true)),
            release("models", "3.0.0", bundle("../escape", "bad")),
            release("models", "4.0.0", bundle("META-INF/test", "bad")),
            pin.replace(BUNDLE, TEXTURES)
        )
        for (entry in invalid) {
            lock.writeText(entry)
            val failure = build("syncAllinAssets", fail = true)
            assertEquals(TaskOutcome.FAILED, failure.task(":syncAllinAssets")?.outcome)
            assertEquals("original", output.resolve("good/file").readText())
        }
        assertFalse(root.resolve("build/generated/escape").exists())
        lock.writeText(release("models","5.0.0",bundle("item","forbidden")))
        build("jar", fail = true, swap = true)
        assertTrue(denied.get() > 0)
    }
}
