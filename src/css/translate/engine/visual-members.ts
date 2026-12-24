import type { Declaration } from "#src/css/translate/types.js";

// Properties drawn through the element's own composition visual. Once a visual
// was handed out, WinUI refuses the transitions it has of its own on the
// element (OpacityTransition, TranslationTransition and the like: access denied).

const INITIAL_VALUES: ReadonlyMap<string, readonly string[]> = new Map([
  ["filter", ["none"]],
  ["backdrop-filter", ["none"]],
  ["mix-blend-mode", ["normal"]],
  ["mask", ["none"]],
  ["mask-image", ["none"]],
  ["clip-path", ["none"]],
  ["corner-top-left-shape", ["round"]],
  ["corner-top-right-shape", ["round"]],
  ["corner-bottom-right-shape", ["round"]],
  ["corner-bottom-left-shape", ["round"]],
  ["animation-timeline", ["auto", "none"]],
  ["position", ["static", "relative", "absolute", "fixed"]]
]);

/** Whether a declaration is drawn through the element's composition visual. */
export function isDrawnOnVisual({ property, value }: Pick<Declaration, "property" | "value">) {
  const initial = INITIAL_VALUES.get(property);
  return initial !== undefined && !initial.includes(value.trim().toLowerCase());
}
