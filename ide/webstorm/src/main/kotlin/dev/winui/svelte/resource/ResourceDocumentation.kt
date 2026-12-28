package dev.winui.svelte.resource

import dev.winui.svelte.color.CssColors
import dev.winui.svelte.color.shownOver
import java.awt.Color

internal object ResourceDocumentation {
  private const val LIGHT_GROUND = 0xF3F3F3
  private const val DARK_GROUND = 0x202020
  private const val SWATCH_WIDTH = 64
  private const val SWATCH_HEIGHT = 28
  private const val FOLLOWS_SYSTEM = "follows the system"

  fun html(resource: WinuiResource): String {
    val heading = "<b>${resource.name}</b> ${resource.kind}"
    if (!resource.isColor) {
      return "<p>$heading</p>"
    }

    val values = "light ${resource.light ?: FOLLOWS_SYSTEM}, dark ${resource.dark ?: FOLLOWS_SYSTEM}"
    return "${swatchTable(resource.light, resource.dark)}<p>$heading<br>$values</p>"
  }

  /** The light and the dark swatch of a color side by side, each drawn over the ground of its theme. */
  fun swatchTable(
    light: String?,
    dark: String?
  ) = "<table cellspacing=\"4\"><tr>${swatchCell(light, LIGHT_GROUND)}${swatchCell(dark, DARK_GROUND)}</tr></table>"

  private fun swatchCell(
    css: String?,
    ground: Int
  ) = "<td bgcolor=\"${shownOver(css, ground)}\" width=\"$SWATCH_WIDTH\" height=\"$SWATCH_HEIGHT\">&nbsp;</td>"

  /** The color as `#rrggbb` once drawn over the theme's ground, since the documentation cannot show a transparency. */
  fun shownOver(
    css: String?,
    ground: Int
  ): String {
    val below = Color(ground)
    val color = css?.let { CssColors.parse(it) } ?: below
    return color.shownOver(below)
  }
}
