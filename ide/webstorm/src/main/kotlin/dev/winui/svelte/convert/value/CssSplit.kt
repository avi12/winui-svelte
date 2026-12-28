package dev.winui.svelte.convert.value

/** One declaration of a list: its lowercase [property], its [value] as written and where that starts. */
internal class CssDeclarationPart(
  val property: String,
  val value: String,
  val valueOffset: Int
)

internal object CssSplit {
  private const val OPEN = '('
  private const val CLOSE = ')'
  private val pixelPattern = Regex("""^(-?\d*\.?\d+)(px)?$""", RegexOption.IGNORE_CASE)

  /** The parts of a CSS value between commas, leaving alone every comma inside parentheses; each part is trimmed. */
  fun commas(text: String) = split(text) { it == ',' }.map { it.trim() }

  /** The statements of a declaration list between semicolons, with their offsets; one inside parentheses stays. */
  fun statements(text: String): List<Pair<String, Int>> {
    var offset = 0
    return split(text) { it == ';' }.map { statement ->
      (statement to offset).also { offset += statement.length + 1 }
    }
  }

  /** The declarations of a list: the lowercase property, the value as written and where that starts in [text]. */
  fun declarations(text: String) =
    statements(text).mapNotNull { (statement, offset) ->
      val colon = statement.indexOf(':')
      val hasColon = colon != -1
      if (!hasColon) {
        return@mapNotNull null
      }

      CssDeclarationPart(
        property = statement.substring(0, colon).trim().lowercase(),
        value = statement.substring(colon + 1),
        valueOffset = offset + colon + 1
      )
    }

  /** The words of a CSS value between whitespace, leaving alone every space inside parentheses. */
  fun words(text: String) = split(text) { it.isWhitespace() }.filter { it.isNotEmpty() }

  /** The index just after the parenthesis that closes the one at [open], or -1 when it never closes. */
  fun closingIndex(
    text: String,
    open: Int
  ): Int {
    var depth = 0
    for (i in open until text.length) {
      depth += depthChange(text[i])
      val isClosed = depth == 0
      if (isClosed) {
        return i + 1
      }
    }

    return -1
  }

  /** The pixels a native length is (`12px`, `12`, `0`), or null for any other unit: WinUI's units are pixels only. */
  fun pixelsOf(word: String) =
    pixelPattern
      .matchEntire(word.trim())
      ?.groupValues
      ?.get(1)
      ?.toDouble()

  private fun depthChange(char: Char) =
    when (char) {
      OPEN -> 1
      CLOSE -> -1
      else -> 0
    }

  private fun split(
    text: String,
    isSeparator: (Char) -> Boolean
  ): List<String> {
    val parts = mutableListOf<String>()
    val current = StringBuilder()
    var depth = 0
    for (char in text) {
      depth += depthChange(char)
      val isBoundary = depth == 0 && isSeparator(char)
      if (isBoundary) {
        parts.add(current.toString())
        current.clear()
        continue
      }

      current.append(char)
    }

    parts.add(current.toString())
    return parts
  }
}
