package dev.winui.svelte.glyph

import com.google.gson.JsonParser

internal object FluentGlyphs {
  private const val RESOURCE = "/fluent-glyphs.json"
  private const val HEX_RADIX = 16

  private val table by lazy {
    val stream =
      FluentGlyphs::class.java.getResourceAsStream(RESOURCE)
        ?: error("$RESOURCE is missing from the plugin")
    JsonParser.parseString(stream.bufferedReader().use { it.readText() }).asJsonObject
  }

  val codePoints: Map<String, Int> by lazy {
    table.getAsJsonObject("glyphs").entrySet().associate { (name, code) -> name to code.asString.toInt(HEX_RADIX) }
  }

  fun label(codePoint: Int) = "U+%04X".format(codePoint)
}
