package dev.winui.svelte.preview

internal enum class EasingKind(
  val id: String
) {
  BEZIER("bezier"),
  STEPS("steps")
}

/** Where `steps()` jumps; anything it does not name jumps at the end, as CSS does by default. */
internal enum class StepJump(
  val id: String
) {
  START("start"),
  END("end"),
  BOTH("both"),
  NONE("none");

  companion object {
    fun named(id: String?) = entries.firstOrNull { it.id == id } ?: END
  }
}

internal data class NamedEasing(
  val name: String,
  val kind: EasingKind,
  val points: List<Double>,
  val count: Int,
  val jump: StepJump
)

internal data class ShadowDepth(
  val depth: Int,
  val use: String
)

internal data class WindowMaterial(
  val name: String,
  val light: String,
  val dark: String,
  val isTranslucent: Boolean
)
