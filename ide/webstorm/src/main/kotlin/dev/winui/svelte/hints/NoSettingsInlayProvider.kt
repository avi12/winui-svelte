package dev.winui.svelte.hints

import com.intellij.codeInsight.hints.ChangeListener
import com.intellij.codeInsight.hints.ImmediateConfigurable
import com.intellij.codeInsight.hints.InlayHintsCollector
import com.intellij.codeInsight.hints.InlayHintsProvider
import com.intellij.codeInsight.hints.InlayHintsSink
import com.intellij.codeInsight.hints.NoSettings
import com.intellij.codeInsight.hints.SettingsKey
import com.intellij.openapi.editor.Editor
import com.intellij.psi.PsiFile
import dev.winui.svelte.project.WinuiProjectService
import javax.swing.JComponent
import javax.swing.JPanel

/** The space between an inlay and the code it sits before or after */
internal const val INLAY_GAP = 3

/** An inlay provider with no settings of its own, that works in the files of a project that uses the library */
abstract class NoSettingsInlayProvider(
  final override val key: SettingsKey<NoSettings>,
  final override val name: String,
  final override val previewText: String
) : InlayHintsProvider<NoSettings> {
  override fun createSettings() = NoSettings()

  override fun createConfigurable(settings: NoSettings) =
    object : ImmediateConfigurable {
      override fun createComponent(listener: ChangeListener): JComponent = JPanel()
    }

  /** Whether the provider has anything to show in the file at all */
  protected open fun isApplicable(file: PsiFile) = WinuiProjectService.of(file.project).isWinuiFile(file)

  /** The collector that adds the inlays of the file */
  protected abstract fun collectorFor(
    file: PsiFile,
    editor: Editor
  ): InlayHintsCollector

  final override fun getCollectorFor(
    file: PsiFile,
    editor: Editor,
    settings: NoSettings,
    sink: InlayHintsSink
  ): InlayHintsCollector? {
    if (!isApplicable(file)) {
      return null
    }
    return collectorFor(file, editor)
  }
}
