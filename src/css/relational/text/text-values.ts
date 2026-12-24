import { splitWords } from "#src/css/parse/math/values.js";
import { FONT, FONT_SIZE, fontSizeIn, RELATIVE_SIZES } from "#src/css/translate/text/build/font-size.js";
import { FONT_WEIGHT, fontWeightIn, relativeWeight } from "#src/css/translate/text/build/font-weight.js";
import { isSizedByFont, sizedValue, valueForSize } from "#src/css/translate/text/build/sized-text.js";
import type { Declaration } from "#src/css/translate/types.js";

/** What the rules of a component say about the text of one element and of the elements around it. */
export interface TextAround {
  /** The declaration of the element's own that sets one of the properties, or null. */
  own(properties: readonly string[]): Declaration | null;
  /** The one of the nearest element around it, or null. */
  around(properties: readonly string[]): Declaration | null;
}

const TEXT_ALIGN = "text-align";
const MATCH_PARENT = "match-parent";
const RELATIVE_WEIGHTS: ReadonlySet<string> = new Set(["bolder", "lighter"]);
const SIZE_PROPERTIES = [FONT_SIZE, FONT];
const WEIGHT_PROPERTIES = [FONT_WEIGHT, FONT];
const LARGER = "larger";
// The step between two sizes CSS asks for.
const SIZE_RATIO = 1.2;
const SIZE_DIGITS = 2;

/** The properties whose rules say what the relative values are relative to. */
export const TEXT_SOURCES: ReadonlySet<string> = new Set([...SIZE_PROPERTIES, ...WEIGHT_PROPERTIES, TEXT_ALIGN]);

function sizeOf(declaration: Declaration | null) {
  return declaration === null ? null : fontSizeIn({
    declaration,
    words: splitWords(declaration.value)
  });
}

// `line-height: 1.5` and `letter-spacing: 1px`: marked where the element has a
// size in px, which the window multiplies by, and else worked out.
function sizedByFont({ declaration, text }: {
  declaration: Declaration;
  text: TextAround;
}) {
  const own = text.own(SIZE_PROPERTIES);
  const pixels = sizeOf(own ?? text.around(SIZE_PROPERTIES));
  const isUnknown = pixels === null;
  if (isUnknown) {
    return null;
  }

  // The window reads a size in px or a keyword of the element itself; it has no number for a step of the type ramp.
  const isWindowReadable = own !== null && !own.value.includes("var(");
  return isWindowReadable ? sizedValue(declaration.value) : valueForSize({
    declaration,
    pixels
  });
}

function relativeSize({ declaration, text }: {
  declaration: Declaration;
  text: TextAround;
}) {
  const pixels = sizeOf(text.around(SIZE_PROPERTIES));
  const isLarger = declaration.value.trim().toLowerCase() === LARGER;
  const ratio = isLarger ? SIZE_RATIO : 1 / SIZE_RATIO;
  return pixels === null ? null : `${Number((pixels * ratio).toFixed(SIZE_DIGITS))}px`;
}

function weightBeside({ declaration, text }: {
  declaration: Declaration;
  text: TextAround;
}) {
  const source = text.around(WEIGHT_PROPERTIES);
  const around = source === null ? null : fontWeightIn({
    declaration: source,
    words: splitWords(source.value)
  });
  return around === null ? null : String(
                                    relativeWeight({
    word: declaration.value.trim(),
    around
  })
                                  );
}

/** Whether a declaration's value depends on the text of the element or of the ones around it. */
export function isRelativeText(declaration: Declaration) {
  const value = declaration.value.trim().toLowerCase();
  const isRelativeSize = declaration.property === FONT_SIZE && RELATIVE_SIZES.has(value);
  const isRelativeWeight = declaration.property === FONT_WEIGHT && RELATIVE_WEIGHTS.has(value);
  const isParentAlignment = declaration.property === TEXT_ALIGN && value === MATCH_PARENT;
  return isRelativeSize || isRelativeWeight || isParentAlignment || isSizedByFont(declaration);
}

/** What a relative declaration comes to on an element, or null where the component does not say. */
export function textValueOn({ declaration, text }: {
  declaration: Declaration;
  text: TextAround;
}) {
  switch (declaration.property) {
    case FONT_SIZE:
      return relativeSize({
        declaration,
        text
      });
    case FONT_WEIGHT:
      return weightBeside({
        declaration,
        text
      });
    case TEXT_ALIGN:
      return text.around([TEXT_ALIGN])?.value ?? null;
    default:
      return sizedByFont({
        declaration,
        text
      });
  }
}
