package dev.winui.svelte.glyph

import com.intellij.codeInsight.hints.FactoryInlayHintsCollector
import com.intellij.codeInsight.hints.InlayHintsSink
import com.intellij.codeInsight.hints.SettingsKey
import com.intellij.openapi.editor.Editor
import com.intellij.psi.PsiElement
import com.intellij.psi.PsiFile
import com.intellij.psi.xml.XmlAttributeValue
import dev.winui.svelte.hints.INLAY_GAP
import dev.winui.svelte.hints.NoSettingsInlayProvider

/** Shows the glyph beside the name that picks it, in the editor line */
class GlyphInlayProvider :
  NoSettingsInlayProvider(
    SettingsKey("winui.svelte.glyph.icons"),
    "winui-svelte glyph icons",
    "<FontIcon glyph=\"Save\" />"
  ) {
  override fun isApplicable(file: PsiFile) = GlyphFont.family != null

  override fun collectorFor(
    file: PsiFile,
    editor: Editor
  ) = object : FactoryInlayHintsCollector(editor) {
    override fun collect(
      element: PsiElement,
      editor: Editor,
      sink: InlayHintsSink
    ): Boolean {
      val value = element as? XmlAttributeValue ?: return true
      if (!GlyphValues.isGlyphValue(value, file)) {
        return true
      }

      for (spot in GlyphValues.spotsOf(value)) {
        val icon = factory.inset(factory.icon(GlyphIcon(spot.codePoint)), right = INLAY_GAP)
        sink.addInlineElement(spot.range.startOffset, true, icon, false)
      }

      return true
    }
  }
}
