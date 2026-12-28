package dev.winui.svelte.icon

import com.intellij.ui.scale.JBUIScale
import java.awt.Component
import java.awt.Graphics
import java.awt.Graphics2D
import javax.swing.Icon

/** An icon whose size is given in device independent pixels and that draws on a canvas of its own */
internal abstract class ScaledIcon(
  private val widthDips: Int,
  private val heightDips: Int = widthDips
) : Icon {
  final override fun getIconWidth() = JBUIScale.scale(widthDips)

  final override fun getIconHeight() = JBUIScale.scale(heightDips)

  final override fun paintIcon(
    component: Component?,
    graphics: Graphics,
    x: Int,
    y: Int
  ) {
    val canvas = graphics.create() as Graphics2D
    try {
      paint(canvas, x, y)
    } finally {
      canvas.dispose()
    }
  }

  /** Draws the icon with its top left corner at the point */
  protected abstract fun paint(
    canvas: Graphics2D,
    x: Int,
    y: Int
  )

  /** Draws the text in the middle of the icon, in the font and color the canvas already has */
  protected fun drawCentered(
    canvas: Graphics2D,
    text: String,
    x: Int,
    y: Int
  ) {
    val metrics = canvas.fontMetrics
    val left = x + (iconWidth - metrics.stringWidth(text)) / 2
    val baseline = y + (iconHeight - metrics.height) / 2 + metrics.ascent
    canvas.drawString(text, left, baseline)
  }
}
