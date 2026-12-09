package dev.winui.svelte.convert.mapping

internal enum class Destination(
  val label: String
) {
  STYLE_BLOCK("<style> block"),
  STYLE_DIRECTIVE("style: directive")
}
