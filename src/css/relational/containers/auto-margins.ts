import { splitWords } from "#src/css/parse/math/values.js";
import { SIDES } from "#src/css/translate/layout/box-properties.js";
import type { Declaration } from "#src/css/translate/types.js";

/** Whether each margin of a child is `auto`. */
export type AutoMargins = Readonly<Record<(typeof SIDES)[number], boolean>>;

const AUTO = "auto";
const MARGIN = "margin";
// The sides a margin property writes, in the order of its values.
const WRITTEN = new Map<string, readonly (typeof SIDES)[number][]>([
  [MARGIN, SIDES],
  ["margin-block", ["top", "bottom"]],
  ["margin-inline", ["left", "right"]],
  ["margin-block-start", ["top"]],
  ["margin-block-end", ["bottom"]],
  ["margin-inline-start", ["left"]],
  ["margin-inline-end", ["right"]],
  ...SIDES.map(side => [`${MARGIN}-${side}`, [side]] as const)
]);
// The value a side takes when its own is left out: CSS's one-to-four value box.
const FALLBACKS = [0, 0, 0, 1];

/** The margin properties, which are read for `auto` and stay in the rules. */
export const MARGIN_MEMBERS: readonly string[] = [...WRITTEN.keys()];

/** Whether a declaration gives a margin the free space. */
export function isAutoMargin({ property, value }: Declaration) {
  return WRITTEN.has(property) && splitWords(value.toLowerCase()).includes(AUTO);
}

/** The margins of a child that are `auto`, the last declaration of each side winning. */
export function autoMargins(declarations: readonly Declaration[]) {
  const margins = {
    top: false,
    right: false,
    bottom: false,
    left: false
  };
  for (const { property, value } of declarations) {
    const words = splitWords(value.toLowerCase());
    for (const [i, side] of (WRITTEN.get(property) ?? []).entries()) {
      const word = words[i] ?? words[FALLBACKS[i] ?? 0] ?? words[0];
      margins[side] = word === AUTO;
    }
  }

  return margins satisfies AutoMargins;
}
