package dev.winui.svelte.picture.editor

import dev.winui.svelte.icon.ScaledIcon
import dev.winui.svelte.picture.load.PictureImages
import java.awt.Color
import java.awt.Graphics2D
import java.awt.RenderingHints
import java.awt.image.BufferedImage

/** A picture scaled into a square, over the color of the taskbar it is for when it is for one. */
internal class PictureIcon(
  private val image: BufferedImage,
  private val size: Int,
  private val background: Color? = null
) : ScaledIcon(size) {
  override fun paint(
    canvas: Graphics2D,
    x: Int,
    y: Int
  ) {
    canvas.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR)
    background?.let {
      canvas.color = it
      canvas.fillRect(x, y, iconWidth, iconHeight)
    }

    val scale = PictureImages.fitScale(image, iconWidth)
    val width = (image.width * scale).toInt()
    val height = (image.height * scale).toInt()
    canvas.drawImage(image, x + (iconWidth - width) / 2, y + (iconHeight - height) / 2, width, height, null)
  }
}
