package dev.winui.svelte.color

import java.awt.Color
import kotlin.math.roundToInt

private const val BYTE_FLOAT = 255.0

/** The `#rrggbbaa` of a color, the one spelling the CSS previews and their shared fixtures use. */
internal fun Color.toHexWithAlpha() = "#%02x%02x%02x%02x".format(red, green, blue, alpha)

/** The `#rrggbb` of a color, with no regard for its alpha. */
internal fun Color.toHex() = "#%02x%02x%02x".format(red, green, blue)

/** The color as `#rrggbb` once seen over [ground], since the documentation popup cannot show a transparency. */
internal fun Color.shownOver(ground: Color): String {
  val alpha = alpha / BYTE_FLOAT

  fun mix(
    top: Int,
    under: Int
  ) = (top * alpha + under * (1 - alpha)).roundToInt()
  return Color(mix(red, ground.red), mix(green, ground.green), mix(blue, ground.blue)).toHex()
}
