package dev.winui.svelte.convert.mapping

internal data class Mapping(
  val cssProperty: String,
  val winuiProperty: String,
  val kind: ConversionKind,
  val enumTypes: Set<String>,
  val keywords: Map<String, String>,
  val defaultValue: String?
)
