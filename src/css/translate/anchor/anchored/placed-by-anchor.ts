import { ANCHOR_WORD } from "#src/css/translate/anchor/anchor-word.js";
import type { Declaration } from "#src/css/translate/types.js";

const AREA = "position-area";
const NO_AREA = "none";
/** The alignment that centers an absolute element on its anchor. */
export const ANCHOR_CENTER = "anchor-center";

/**
 * Whether an element's rules place it by an anchor: a cell of `position-area`,
 * a length measured from one, or `anchor-center`. The position group leaves
 * such an element to the anchored one.
 */
export function isPlacedByAnchor(computed: ReadonlyMap<string, Declaration>) {
  const hasArea = (computed.get(AREA)?.value ?? NO_AREA) !== NO_AREA;
  return hasArea || [...computed.values()].some(({ value }) => value.startsWith(ANCHOR_WORD) || value === ANCHOR_CENTER);
}
