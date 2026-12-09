// Whether a cascade makes its element a wrapping canvas, apart from the wrap
// group so the control groups can ask without carrying it.

import type { GroupInput } from "#src/css/translate/engine/property-kit.js";

/** The element type that wraps. */
export const CANVAS = "canvas";

/** The values of `flex-wrap` that wrap. */
export const WrapWord = {
  WRAP: "wrap",
  REVERSE: "wrap-reverse"
} as const;

const WRAPPING_WORDS: ReadonlySet<string> = new Set(Object.values(WrapWord));

/** Whether the element may be a canvas and its `flex-wrap` wraps. */
export function isWrappingCanvas({ options, computed }: GroupInput) {
  const { elementType } = options;
  const isCanvas = elementType === null || elementType === CANVAS;
  return isCanvas && WRAPPING_WORDS.has(computed.get("flex-wrap")?.value.toLowerCase() ?? "");
}
