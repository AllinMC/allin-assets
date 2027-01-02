import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    kotlin("jvm") version "2.1.20"
    `java-gradle-plugin`
    `maven-publish`
}

group = "top.wcpe.allinassets"
version = "0.1.0"

repositories { mavenCentral() }

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
    withSourcesJar()
}
kotlin.compilerOptions.jvmTarget.set(JvmTarget.JVM_17)

dependencies {
    compileOnly(localGroovy())
    testImplementation("org.junit.jupiter:junit-jupiter:5.11.4")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher:1.11.4")
}

gradlePlugin {
    plugins {
        create("allinAssetsSettings") {
            id = "top.wcpe.allinassets.settings"
            implementationClass = "top.wcpe.allinassets.AllinAssetsSettingsPlugin"
            displayName = "AllinAssets Settings"
            description = "Register exclusive AllinAssets repositories in Gradle Settings."
        }
        create("allinAssets") {
            id = "top.wcpe.allinassets"
            implementationClass = "top.wcpe.allinassets.AllinAssetsPlugin"
            displayName = "AllinAssets"
            description = "Resolve and verify locked AllinAssets releases for JVM resources."
        }
    }
}

publishing {
    repositories {
        maven {
            name = "staging"
            url = uri(layout.buildDirectory.dir("repository"))
        }
    }
}

tasks.test {
    useJUnitPlatform()
    dependsOn("publishAllPublicationsToStagingRepository")
    systemProperty("plugin.repository", layout.buildDirectory.dir("repository").get().asFile)
    systemProperty("plugin.version", version)
}
