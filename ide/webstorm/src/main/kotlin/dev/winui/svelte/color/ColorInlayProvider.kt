package dev.winui.svelte.color

import com.intellij.codeInsight.hints.FactoryInlayHintsCollector
import com.intellij.codeInsight.hints.InlayHintsSink
import com.intellij.codeInsight.hints.SettingsKey
import com.intellij.openapi.editor.Editor
import com.intellij.psi.PsiElement
import com.intellij.psi.PsiFile
import com.intellij.psi.xml.XmlAttribute
import dev.winui.svelte.convert.mapping.ConversionTable
import dev.winui.svelte.hints.INLAY_GAP
import dev.winui.svelte.hints.NoSettingsInlayProvider

/** Shows a swatch beside every color the library takes, in the editor line */
class ColorInlayProvider :
  NoSettingsInlayProvider(
    SettingsKey("winui.svelte.color.swatches"),
    "winui-svelte color swatches",
    "<Border background=\"red\" style:color=\"#0af\" />"
  ) {
  override fun collectorFor(
    file: PsiFile,
    editor: Editor
  ) = object : FactoryInlayHintsCollector(editor) {
    override fun collect(
      element: PsiElement,
      editor: Editor,
      sink: InlayHintsSink
    ): Boolean {
      val attribute = element as? XmlAttribute ?: return true
      val valueElement = attribute.valueElement ?: return true
      val textStart = valueElement.textRange.startOffset + valueElement.text.indexOf(attribute.value.orEmpty())
      for (spot in ColorSpots.of(attribute.name, attribute.value.orEmpty(), ConversionTable.bundled)) {
        val color = CssColors.parse(spot.text) ?: continue
        val swatch = factory.inset(factory.icon(ColorSwatchIcon(color)), right = INLAY_GAP)
        sink.addInlineElement(textStart + spot.offset, true, swatch, false)
      }

      return true
    }
  }
}
