package dev.winui.svelte.picture.editor

import com.intellij.ui.JBColor
import com.intellij.ui.scale.JBUIScale
import dev.winui.svelte.icon.ScaledIcon
import java.awt.BasicStroke
import java.awt.Graphics2D
import java.awt.RenderingHints

/** A grey frame with a cross, drawn where a picture cannot be shown; the hover says why. */
internal class PlaceholderIcon(
  private val size: Int
) : ScaledIcon(size) {
  override fun paint(
    canvas: Graphics2D,
    x: Int,
    y: Int
  ) {
    canvas.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
    canvas.color = JBColor.GRAY
    canvas.stroke = BasicStroke(JBUIScale.scale(1f))
    val inset = iconWidth / INSET_DIVISOR
    val side = iconWidth - 2 * inset
    canvas.drawRect(x + inset, y + inset, side, side)
    canvas.drawLine(x + inset, y + inset, x + inset + side, y + inset + side)
    canvas.drawLine(x + inset + side, y + inset, x + inset, y + inset + side)
  }

  private companion object {
    const val INSET_DIVISOR = 8
  }
}
