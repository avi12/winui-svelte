package dev.winui.svelte.preview.paint

import com.intellij.ui.JBColor
import dev.winui.svelte.icon.ScaledIcon
import java.awt.Graphics2D

internal class GradientBarIcon(
  private val stops: List<GradientStop>
) : ScaledIcon(WIDTH, HEIGHT) {
  override fun paint(
    canvas: Graphics2D,
    x: Int,
    y: Int
  ) {
    for (column in 0 until iconWidth) {
      canvas.color = Gradients.colorAt(stops, column.toDouble() / (iconWidth - 1))
      canvas.fillRect(x + column, y, 1, iconHeight)
    }

    canvas.color = JBColor.border()
    canvas.drawRect(x, y, iconWidth - 1, iconHeight - 1)
  }

  private companion object {
    const val WIDTH = 36
    const val HEIGHT = 12
  }
}
