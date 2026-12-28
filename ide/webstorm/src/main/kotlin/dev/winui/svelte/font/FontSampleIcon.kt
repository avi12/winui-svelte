package dev.winui.svelte.font

import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.ui.scale.JBUIScale
import dev.winui.svelte.icon.ScaledIcon
import java.awt.Font
import java.awt.Graphics2D
import java.awt.RenderingHints

internal class FontSampleIcon(
  private val family: String
) : ScaledIcon(WIDTH, HEIGHT) {
  override fun paint(
    canvas: Graphics2D,
    x: Int,
    y: Int
  ) {
    canvas.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON)
    canvas.font = Font(family, Font.PLAIN, 1).deriveFont(JBUIScale.scale(FONT_SIZE))
    canvas.color = EditorColorsManager.getInstance().globalScheme.defaultForeground
    drawCentered(canvas, SAMPLE, x, y)
  }

  private companion object {
    const val SAMPLE = "Aa"
    const val WIDTH = 22
    const val HEIGHT = 16
    const val FONT_SIZE = 13f
  }
}
