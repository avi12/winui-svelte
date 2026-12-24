import { parsePercent } from "#src/css/parse/math/values.js";
import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";

/** The property the width of a font is lowered from; `font-width` is its new name. */
export const FONT_STRETCH = "font-stretch";

// CSS's keywords with the share of the normal width each is; WinUI's FontStretch has these nine and no width between.
const STRETCH_SHARES: readonly (readonly [string, number])[] = [
  ["ultra-condensed", 0.5],
  ["extra-condensed", 0.625],
  ["condensed", 0.75],
  ["semi-condensed", 0.875],
  ["normal", 1],
  ["semi-expanded", 1.125],
  ["expanded", 1.25],
  ["extra-expanded", 1.5],
  ["ultra-expanded", 2]
];

function nearestKeyword(share: number) {
  const byDistance = STRETCH_SHARES.toSorted(([, first], [, second]) => Math.abs(first - share) - Math.abs(second - share));
  return byDistance[0]?.[0] ?? "";
}

/** `font-stretch` and `font-width`: a keyword, or a percentage as the nearest one. */
export function expandFontStretch({ declaration }: ExpansionInput) {
  const share = parsePercent(declaration.value.trim());
  const isPercentage = share !== null;
  return [longhand({
    declaration,
    property: FONT_STRETCH,
    value: isPercentage ? nearestKeyword(share) : declaration.value
  })];
}
