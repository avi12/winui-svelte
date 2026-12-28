package dev.winui.svelte.preview

import com.intellij.codeInsight.hints.FactoryInlayHintsCollector
import com.intellij.codeInsight.hints.InlayHintsSink
import com.intellij.codeInsight.hints.SettingsKey
import com.intellij.openapi.editor.Editor
import com.intellij.psi.PsiElement
import com.intellij.psi.PsiFile
import dev.winui.svelte.hints.INLAY_GAP
import dev.winui.svelte.hints.NoSettingsInlayProvider
import dev.winui.svelte.preview.motion.EasingCurveIcon
import dev.winui.svelte.preview.paint.GradientBarIcon
import dev.winui.svelte.settings.Settings

/**
 * The previews that sit in the line: a bar beside a gradient, a curve beside an easing, the contrast ratio after a
 * text color and the answer after an `@media` condition. Each is a setting of the plugin, not of this provider.
 */
class CssPreviewInlayProvider :
  NoSettingsInlayProvider(
    SettingsKey("winui.svelte.css.previews"),
    "winui-svelte CSS previews",
    "<style>\n.a { color: #767676; background: #fff; background-image: linear-gradient(red, blue) }\n</style>"
  ) {
  override fun collectorFor(
    file: PsiFile,
    editor: Editor
  ) = object : FactoryInlayHintsCollector(editor) {
    private val previewSettings = Settings.of(file.project)

    override fun collect(
      element: PsiElement,
      editor: Editor,
      sink: InlayHintsSink
    ): Boolean {
      val isFile = element is PsiFile
      if (!isFile) {
        return true
      }

      val previews = CssPreviews.of(element.text, previewSettings.enabledPreviews, previewSettings.mediaEnvironment)
      for (preview in previews) {
        preview.inline?.let { sink.addInlineElement(it.offset, true, inlineOf(it.visual), false) }
        preview.hint?.let {
          sink.addInlineElement(it.offset, true, factory.inset(factory.smallText(it.label), left = INLAY_GAP), false)
        }
      }

      return false
    }

    private fun inlineOf(visual: InlineVisual) =
      factory.inset(
        factory.icon(
          when (visual) {
            is InlineVisual.Gradient -> GradientBarIcon(visual.stops)
            is InlineVisual.Curve -> EasingCurveIcon(visual.samples)
          }
        ),
        right = INLAY_GAP
      )
  }
}
