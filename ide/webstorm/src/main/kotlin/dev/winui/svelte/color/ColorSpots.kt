package dev.winui.svelte.color

import dev.winui.svelte.convert.mapping.ConversionKind
import dev.winui.svelte.convert.mapping.ConversionTable
import dev.winui.svelte.convert.value.CssSplit

internal data class ColorSpot(
  val offset: Int,
  val text: String
)

internal object ColorSpots {
  private const val STYLE = "style"
  private const val STYLE_DIRECTIVE = "style:"

  fun of(
    attributeName: String,
    value: String,
    table: ConversionTable
  ): List<ColorSpot> {
    val mapping = table.mappingOf(attributeName)
    val isColorMapping = mapping?.kind == ConversionKind.COLOR
    if (isColorMapping) {
      return listOfNotNull(spotOf(value, 0))
    }

    if (attributeName.startsWith(STYLE_DIRECTIVE)) {
      val isColor = table.isColorProperty(attributeName.removePrefix(STYLE_DIRECTIVE))
      return when {
        isColor -> listOfNotNull(spotOf(value, 0))
        else -> emptyList()
      }
    }

    val isStyle = attributeName == STYLE
    if (!isStyle) {
      return emptyList()
    }

    return CssSplit
      .declarations(value)
      .filter { table.isColorProperty(it.property) }
      .mapNotNull { spotOf(it.value, it.valueOffset) }
  }

  private fun spotOf(
    text: String,
    offset: Int
  ): ColorSpot? {
    val leading = text.length - text.trimStart().length
    val trimmed = text.trim().removeSuffix("!important").trim()
    return trimmed.takeIf { CssColors.parse(it) != null }?.let { ColorSpot(offset + leading, it) }
  }
}
