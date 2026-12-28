package dev.winui.svelte.glyph

import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.ui.scale.JBUIScale
import dev.winui.svelte.icon.ScaledIcon
import java.awt.Color
import java.awt.Graphics2D
import java.awt.RenderingHints

internal class GlyphIcon(
  private val codePoint: Int,
  private val color: () -> Color = { EditorColorsManager.getInstance().globalScheme.defaultForeground }
) : ScaledIcon(SIZE) {
  override fun paint(
    canvas: Graphics2D,
    x: Int,
    y: Int
  ) {
    val font = GlyphFont.font(JBUIScale.scale(GLYPH_SIZE)) ?: return
    if (!font.canDisplay(codePoint)) {
      return
    }

    canvas.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON)
    canvas.font = font
    canvas.color = color()
    drawCentered(canvas, String(Character.toChars(codePoint)), x, y)
  }

  private companion object {
    const val SIZE = 16
    const val GLYPH_SIZE = 14f
  }
}
