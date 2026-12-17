package dev.winui.svelte.preview.media

import dev.winui.svelte.convert.value.CssSplit

internal enum class Theme(
  val id: String
) {
  LIGHT("light"),
  DARK("dark");

  companion object {
    fun named(id: String) = entries.firstOrNull { it.id == id } ?: DARK
  }
}

internal data class MediaEnvironment(
  val theme: Theme,
  val isReducedMotion: Boolean,
  val width: Int,
  val height: Int
)

internal data class MediaPart(
  val text: String,
  val isMatching: Boolean?,
  val detail: String
)

internal data class MediaAnswer(
  val isMatching: Boolean?,
  val parts: List<MediaPart>
) {
  val label
    get() =
      when (isMatching) {
        null -> "now: unknown"
        true -> "now: yes"
        false -> "now: no"
      }
}

private enum class SizeFeature(
  val id: String,
  val sizeIn: (MediaEnvironment) -> Int
) {
  WIDTH("width", MediaEnvironment::width),
  HEIGHT("height", MediaEnvironment::height);

  companion object {
    fun named(id: String) = entries.firstOrNull { it.id == id }
  }
}

private enum class RangeOperator(
  val symbol: String,
  val holds: (Double, Double) -> Boolean
) {
  BELOW("<", { actual, value -> actual < value }),
  AT_MOST("<=", { actual, value -> actual <= value }),
  ABOVE(">", { actual, value -> actual > value }),
  AT_LEAST(">=", { actual, value -> actual >= value }),
  EQUAL("=", { actual, value -> actual == value });

  /** The same comparison read from the other side, as in `600px <= width`. */
  fun flipped() =
    when (this) {
      BELOW -> ABOVE
      AT_MOST -> AT_LEAST
      ABOVE -> BELOW
      AT_LEAST -> AT_MOST
      EQUAL -> EQUAL
    }

  companion object {
    fun of(symbol: String) = entries.firstOrNull { it.symbol == symbol } ?: EQUAL
  }
}

private class Comparison(
  val feature: SizeFeature,
  val operator: RangeOperator,
  val value: Double?
)

/**
 * Whether the condition of an `@media` rule holds in an assumed environment (never the OS), part by part: the
 * `prefers-color-scheme` and `prefers-reduced-motion` features, `width` and `height` as `min-` and `max-` features,
 * as `(width >= 600px)` ranges and as `(400px <= width <= 800px)` chains, and the media types. Queries joined by a
 * comma hold when any holds; a part it does not know leaves the answer unknown.
 */
internal object MediaConditions {
  private val feature = Regex("""^\(\s*(?<name>[a-z-]+)\s*(?::\s*(?<value>[^)]+?))?\s*\)$""", RegexOption.IGNORE_CASE)
  private val range =
    Regex(
      """^\(\s*(?<left>[^<>=\s]+)\s*(?<first><=|>=|<|>|=)\s*(?<middle>[^<>=\s]+)\s*""" +
        """(?:(?<second><=|>=|<|>)\s*(?<right>[^<>=\s]+)\s*)?\)$"""
    )
  private val length = Regex("""^(-?\d*\.?\d+)px$""", RegexOption.IGNORE_CASE)
  private val limit = Regex("""^(?<limit>min|max)-(?<name>width|height)$""")
  private val negation = Regex("""^not\s""", RegexOption.IGNORE_CASE)
  private val modifier = Regex("""^(?:not|only)\s+""", RegexOption.IGNORE_CASE)
  private val conjunction = Regex("""\s+and\s+""", RegexOption.IGNORE_CASE)
  private val mediaTypes = setOf("all", "screen", "print")

  fun evaluate(
    condition: String,
    environment: MediaEnvironment
  ): MediaAnswer {
    val results = CssSplit.commas(condition).map { queryResult(it, environment) }
    val isAny = results.any { it.first == true }
    val isUnknown = results.any { it.first == null }
    val isMatching =
      when {
        isAny -> true
        isUnknown -> null
        else -> false
      }
    return MediaAnswer(isMatching, results.flatMap { it.second })
  }

  private fun lengthOf(word: String) =
    length
      .matchEntire(word)
      ?.groupValues
      ?.get(1)
      ?.toDouble()

  private fun rangeComparisons(text: String): List<Comparison> {
    val groups = range.matchEntire(text)?.groups ?: return emptyList()
    val left = groups["left"]?.value.orEmpty()
    val first = RangeOperator.of(groups["first"]?.value.orEmpty())
    val middle = groups["middle"]?.value.orEmpty()
    val leftFeature = SizeFeature.named(left)
    val hasLeftFeature = leftFeature != null
    if (hasLeftFeature) {
      return listOf(Comparison(leftFeature, first, lengthOf(middle)))
    }

    val middleFeature = SizeFeature.named(middle) ?: return emptyList()
    val lower = Comparison(middleFeature, first.flipped(), lengthOf(left))
    val second = groups["second"]?.value ?: return listOf(lower)
    val upper = Comparison(middleFeature, RangeOperator.of(second), lengthOf(groups["right"]?.value.orEmpty()))
    return listOf(lower, upper)
  }

  private fun featureComparisons(text: String): List<Comparison> {
    val groups = feature.matchEntire(text)?.groups
    val name =
      groups
        ?.get("name")
        ?.value
        .orEmpty()
        .lowercase()
    val value =
      lengthOf(
        groups
          ?.get("value")
          ?.value
          .orEmpty()
          .trim()
      )
    val bound = limit.matchEntire(name)?.groups
    val hasBound = bound != null
    if (hasBound) {
      val isMin = bound["limit"]?.value == "min"
      val operator =
        if (isMin) {
          RangeOperator.AT_LEAST
        } else {
          RangeOperator.AT_MOST
        }
      val bounded = SizeFeature.named(bound["name"]?.value.orEmpty()) ?: return emptyList()
      return listOf(Comparison(bounded, operator, value))
    }

    val exact = SizeFeature.named(name) ?: return emptyList()
    return listOf(Comparison(exact, RangeOperator.EQUAL, value))
  }

  private fun sizePart(
    text: String,
    comparisons: List<Comparison>,
    environment: MediaEnvironment
  ): MediaPart {
    val known = comparisons.filter { it.value != null }
    val isReadable = known.size == comparisons.size
    val isMatching =
      if (isReadable) {
        known.all { it.operator.holds(it.feature.sizeIn(environment).toDouble(), it.value ?: Double.NaN) }
      } else {
        null
      }
    return MediaPart(
      text,
      isMatching,
      known.joinToString(", ") {
        "${it.feature.id} is ${it.feature.sizeIn(environment)}px"
      }
    )
  }

  private fun partOf(
    text: String,
    environment: MediaEnvironment
  ): MediaPart {
    val groups = feature.matchEntire(text)?.groups
    val name = groups?.get("name")?.value?.lowercase()
    val value =
      groups
        ?.get("value")
        ?.value
        ?.trim()
        ?.lowercase()
    val isColorScheme = name == "prefers-color-scheme"
    if (isColorScheme) {
      return MediaPart(text, value == environment.theme.id, "the theme is ${environment.theme.id}")
    }

    val isReducedMotion = name == "prefers-reduced-motion"
    if (isReducedMotion) {
      val state =
        if (environment.isReducedMotion) {
          "on"
        } else {
          "off"
        }
      val isReduceQuery = value == "reduce"
      return MediaPart(text, isReduceQuery == environment.isReducedMotion, "reduced motion is $state")
    }

    val comparisons = rangeComparisons(text) + featureComparisons(text)
    if (comparisons.isNotEmpty()) {
      return sizePart(text, comparisons, environment)
    }

    val type = text.lowercase()
    val isType = type in mediaTypes
    return when {
      isType -> MediaPart(text, type != "print", "an app is a screen")
      else -> MediaPart(text, null, "not evaluated")
    }
  }

  private fun queryResult(
    query: String,
    environment: MediaEnvironment
  ): Pair<Boolean?, List<MediaPart>> {
    val trimmed = query.trim()
    val isNegated = negation.containsMatchIn(trimmed)
    val parts = trimmed.replace(modifier, "").split(conjunction).map { partOf(it.trim(), environment) }
    val isUnknown = parts.any { it.isMatching == null }
    val isAll = parts.all { it.isMatching == true }
    return (
      if (isUnknown) {
        null
      } else {
        isAll != isNegated
      }
    ) to parts
  }
}
