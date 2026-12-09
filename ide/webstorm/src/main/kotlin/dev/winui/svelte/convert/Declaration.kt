package dev.winui.svelte.convert

internal data class Declaration(
  val property: String,
  val value: String
) {
  val text get() = "$property: $value;"
}
