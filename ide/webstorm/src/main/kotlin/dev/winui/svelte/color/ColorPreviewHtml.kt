package dev.winui.svelte.color

import dev.winui.svelte.preview.PreviewText
import dev.winui.svelte.preview.WindowMaterial
import dev.winui.svelte.preview.paint.ContrastPair
import dev.winui.svelte.preview.paint.GradientStop
import dev.winui.svelte.preview.paint.Gradients
import dev.winui.svelte.resource.ResourceDocumentation
import java.awt.Color

/** The documentation popup's drawings of colors (a gradient bar, a text sample, a material), as tables of cells. */
internal object ColorPreviewHtml {
  private const val BAR_CELLS = 32
  private const val BAR_CELL_WIDTH = 6
  private const val BAR_HEIGHT = 18

  fun gradientBar(stops: List<GradientStop>): String {
    val cells =
      (0 until BAR_CELLS).joinToString("") { i ->
        val color = Gradients.colorAt(stops, i.toDouble() / (BAR_CELLS - 1))
        "<td bgcolor=\"${color.shownOver(Color.WHITE)}\" width=\"$BAR_CELL_WIDTH\" height=\"$BAR_HEIGHT\"></td>"
      }
    return "<table cellspacing=\"0\" cellpadding=\"0\"><tr>$cells</tr></table>"
  }

  fun stopList(stops: List<GradientStop>): String {
    val items =
      stops.joinToString("") {
        "<li><code>${it.color.toHexWithAlpha()}</code> at ${PreviewText.percent(it.position)}</li>"
      }
    return "<ul>$items</ul>"
  }

  fun sample(pair: ContrastPair) =
    "<table cellspacing=\"0\" cellpadding=\"6\"><tr><td bgcolor=\"${pair.backgroundColor.shownOver(Color.WHITE)}\">" +
      "<font color=\"${pair.foregroundColor.shownOver(
        pair.backgroundColor
      )}\" size=\"5\"><b>Aa Bb</b></font></td></tr></table>"

  fun material(material: WindowMaterial) = ResourceDocumentation.swatchTable(material.light, material.dark)
}
