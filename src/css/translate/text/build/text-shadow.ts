import { parseColor } from "#src/css/parse/color/colors.js";
import { resolveModernColors } from "#src/css/parse/color/modern-colors.js";
import { parseLength, parseVariable, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import type { Declaration } from "#src/css/translate/types.js";

// A text has nothing but its letters, so the shadow of a text is the drop
// shadow of what the element draws: `text-shadow` is a `filter`, under the
// filters the same rule has.

const TEXT_SHADOW = "text-shadow";
const FILTER = "filter";
const NONE = "none";
const CURRENT_COLOR = "currentcolor";
const LEAST_LENGTHS = 2;
const MOST_LENGTHS = 3;

function isColor(word: string) {
  const color = parseColor(resolveModernColors({ value: word }));
  return color !== null || word.toLowerCase() === CURRENT_COLOR || parseVariable(word) !== null;
}

/** One shadow (`1px 1px 2px black`) as the filter function that draws it, or null for anything else. */
export function shadowFilter(value: string) {
  const words = splitWords(value);
  const lengths = words.filter(word => parseLength(word) !== null);
  const [color = CURRENT_COLOR, ...rest] = words.filter(word => parseLength(word) === null);
  const isCounted = lengths.length >= LEAST_LENGTHS && lengths.length <= MOST_LENGTHS && rest.length === 0;
  const isShadow = splitCommas(value).length === 1 && isCounted && isColor(color);
  return isShadow ? `drop-shadow(${[...lengths, color].join(" ")})` : null;
}

/** The declarations of a rule with its `text-shadow` written as the first filter of the element. */
export function withTextShadow(declarations: readonly Declaration[]) {
  const shadow = declarations.findLast(({ property, value }) => property === TEXT_SHADOW && shadowFilter(value) !== null);
  const isShadowed = shadow !== undefined;
  if (!isShadowed) {
    return declarations;
  }

  const filters = declarations.findLast(({ property, value }) => property === FILTER && value.trim().toLowerCase() !== NONE)?.value ?? "";
  const filter = longhand({
    declaration: shadow,
    property: FILTER,
    value: `${shadowFilter(shadow.value)} ${filters}`.trim()
  });
  return [
    ...declarations.filter(declaration => declaration !== shadow && declaration.property !== FILTER),
    filter
  ];
}
