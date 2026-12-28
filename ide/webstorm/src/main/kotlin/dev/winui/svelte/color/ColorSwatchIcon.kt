package dev.winui.svelte.color

import com.intellij.ui.JBColor
import com.intellij.ui.scale.JBUIScale
import dev.winui.svelte.icon.ScaledIcon
import java.awt.Color
import java.awt.Graphics2D
import java.awt.RenderingHints

internal class ColorSwatchIcon(
  private val color: Color
) : ScaledIcon(SIZE) {
  override fun paint(
    canvas: Graphics2D,
    x: Int,
    y: Int
  ) {
    canvas.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
    val arc = JBUIScale.scale(ARC)
    canvas.color = color
    canvas.fillRoundRect(x, y, iconWidth - 1, iconHeight - 1, arc, arc)
    canvas.color = JBColor.border()
    canvas.drawRoundRect(x, y, iconWidth - 1, iconHeight - 1, arc, arc)
  }

  private companion object {
    const val SIZE = 12
    const val ARC = 3
  }
}
