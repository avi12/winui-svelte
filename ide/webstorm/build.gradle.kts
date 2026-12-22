import org.jetbrains.intellij.platform.gradle.TestFrameworkType

plugins {
  kotlin("jvm") version "2.5.0"
  id("org.jetbrains.intellij.platform") version "2.20.1"
  id("org.jlleitschuh.gradle.ktlint") version "15.0.0"
  id("io.gitlab.arturbosch.detekt") version "1.23.8"
}

group = "dev.winui.svelte"
version = providers.gradleProperty("pluginVersion").get()

val webstormHome = providers.gradleProperty("webstormHome").orElse(providers.environmentVariable("WEBSTORM_HOME"))

repositories {
  mavenCentral()
  intellijPlatform {
    defaultRepositories()
  }
}

dependencies {
  intellijPlatform {
    local(webstormHome.get())
    compatiblePlugin("dev.blachut.svelte.lang")
    bundledPlugin("JavaScript")
    bundledPlugin("com.intellij.css")
    testFramework(TestFrameworkType.Platform)
  }
  testImplementation(platform("org.junit:junit-bom:6.1.3"))
  testImplementation("org.junit.jupiter:junit-jupiter")
  testImplementation("junit:junit:4.13.2")
  testRuntimeOnly("org.junit.vintage:junit-vintage-engine")
  testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

// The data set both editor plugins read lives with the shared code
sourceSets {
  main {
    resources.srcDir("../shared/data")
  }
}

kotlin {
  jvmToolchain(24)
}

intellijPlatform {
  pluginConfiguration {
    name = "winui-svelte"
    ideaVersion {
      sinceBuild = "262"
      untilBuild = provider { null }
    }
  }
  buildSearchableOptions = false
  pluginVerification {
    ides {
      local(webstormHome.get())
    }
  }
}

tasks.processResources {
  from("../picture-previews.spec.json")
}

tasks.test {
  useJUnitPlatform()
}

ktlint {
  version.set("1.8.0")
  ignoreFailures.set(false)
  reporters {
    reporter(org.jlleitschuh.gradle.ktlint.reporter.ReporterType.PLAIN)
  }
}

detekt {
  buildUponDefaultConfig = true
  config.setFrom(
    files(
      "$rootDir/../../node_modules/lint-config/packages/kotlin-config/detekt.yml",
      "$projectDir/config/detekt/detekt.yml"
    ).filter { it.exists() }
  )
  autoCorrect = false
}

tasks.withType<io.gitlab.arturbosch.detekt.Detekt>().configureEach {
  jvmTarget = "21"
}

tasks.register("ktLint") {
  group = "verification"
  description = "Run ktlint + detekt through Gradle (bun run lint:kotlin runs the same checks without it)."
  dependsOn("ktlintCheck", "detekt")
}

tasks.register("ktLintFix") {
  group = "verification"
  description = "Auto-fix ktlint formatting, then run detekt."
  dependsOn("ktlintFormat", "detekt")
}
