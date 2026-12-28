package dev.winui.svelte.resource

import com.intellij.codeInsight.completion.CompletionContributor
import com.intellij.codeInsight.completion.CompletionParameters
import com.intellij.codeInsight.completion.CompletionResultSet
import com.intellij.codeInsight.completion.CompletionType
import dev.winui.svelte.project.WinuiIdeData
import dev.winui.svelte.project.WinuiProjectService
import dev.winui.svelte.settings.Settings

/** Completes the theme resource names where the library takes a resource */
class ResourceCompletionContributor : CompletionContributor() {
  override fun fillCompletionVariants(
    parameters: CompletionParameters,
    result: CompletionResultSet
  ) {
    val file = parameters.originalFile
    val project = file.project
    val reference = ResourceReferences.at(file.text, parameters.offset)
    val isBasic = parameters.completionType == CompletionType.BASIC
    val isSkipped = !isBasic || reference == null || !Settings.of(project).isResourceHintsEnabled
    if (isSkipped) {
      return
    }

    if (!WinuiProjectService.of(project).isWinuiElement(file)) {
      return
    }

    val prefixed = result.withPrefixMatcher(reference.textBefore(parameters.offset))
    WinuiIdeData.resources.forEach { prefixed.addElement(ResourceLookup.of(it)) }
  }
}
