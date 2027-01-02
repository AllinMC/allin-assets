package top.wcpe.allinassets

import org.gradle.testkit.runner.GradleRunner
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.junit.jupiter.api.Assertions.assertTrue
import java.io.File

class PluginTest {
    @TempDir lateinit var root: File

    @Test fun `unrelated tasks do not require credentials or a lock`() {
        root.resolve("settings.gradle").writeText("rootProject.name = 'sample'")
        root.resolve("build.gradle").writeText("plugins { id 'top.wcpe.allinassets' }")
        val result = GradleRunner.create().withProjectDir(root).withPluginClasspath()
            .withArguments("tasks", "--all", "--max-workers=2").build()
        assertTrue(result.output.contains("syncAllinAssets"))
    }
}
