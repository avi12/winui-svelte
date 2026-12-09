package dev.winui.svelte.convert

import com.intellij.openapi.project.Project
import dev.winui.svelte.convert.mapping.Destination
import dev.winui.svelte.settings.Settings

internal fun withDestination(
  project: Project,
  destination: Destination,
  body: () -> Unit
) {
  val settings = Settings.of(project)
  val before = settings.destination
  settings.destination = destination
  try {
    body()
  } finally {
    settings.destination = before
  }
}
