package dev.winui.svelte.color

import dev.winui.svelte.convert.mapping.ConversionKind
import dev.winui.svelte.convert.mapping.ConversionTable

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

    return declarationsOf(
      value
    ).filter { (property, _) -> table.isColorProperty(property) }.mapNotNull { (_, spot) -> spot }
  }

  private fun declarationsOf(style: String): List<Pair<String, ColorSpot?>> {
    var start = 0
    return style.split(";").mapNotNull { declaration ->
      val declarationStart = start
      start += declaration.length + 1
      val colon = declaration.indexOf(':')
      val hasColon = colon != -1
      if (!hasColon) {
        return@mapNotNull null
      }

      val property = declaration.substring(0, colon).trim().lowercase()
      property to spotOf(declaration.substring(colon + 1), declarationStart + colon + 1)
    }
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
