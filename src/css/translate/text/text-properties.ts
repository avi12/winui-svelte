import { enumMap, setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput } from "#src/css/translate/engine/property-kit.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { parseNumber, splitCommas } from "#src/css/parse/math/values.js";

/** The size of WinUI's body text, which an element has when nothing gives it another. */
export const BODY_FONT_SIZE = 14;

/** The initial value of `line-height` and `letter-spacing`. */
export const NORMAL = "normal";


/** WinUI's FontWeights, by name and weight. */
export const FONT_WEIGHTS = [
  {
    name: "Thin",
    weight: 100
  },
  {
    name: "ExtraLight",
    weight: 200
  },
  {
    name: "Light",
    weight: 300
  },
  {
    name: "SemiLight",
    weight: 350
  },
  {
    name: "Normal",
    weight: 400
  },
  {
    name: "Medium",
    weight: 500
  },
  {
    name: "SemiBold",
    weight: 600
  },
  {
    name: "Bold",
    weight: 700
  },
  {
    name: "ExtraBold",
    weight: 800
  },
  {
    name: "Black",
    weight: 900
  },
  {
    name: "ExtraBlack",
    weight: 950
  }
] as const;

const FONT_WEIGHT_KEYWORDS = enumMap([
  ["normal", "Normal"],
  ["bold", "Bold"]
]);

const GENERIC_FAMILIES = enumMap([
  ["system-ui", "Segoe UI Variable"],
  ["sans-serif", "Segoe UI"],
  ["serif", "Cambria"],
  ["monospace", "Consolas"],
  ["ui-monospace", "Consolas"]
]);

/** `text-align`. */
export const textAlignments = enumMap([
  ["left", "Left"],
  ["start", "Left"],
  ["center", "Center"],
  ["right", "Right"],
  ["end", "Right"],
  ["justify", "Justify"]
]);

/** `text-wrap`. */
export const wrapKeywords = enumMap([
  ["wrap", "Wrap"],
  ["nowrap", "NoWrap"],
  ["stable", "Wrap"]
]);

/** `white-space`: a TextBlock keeps the spaces and line breaks of its `text`, so `pre` and `pre-wrap` say how it wraps. */
export const whiteSpaceKeywords = enumMap([
  ["normal", "Wrap"],
  ["nowrap", "NoWrap"],
  ["pre", "NoWrap"],
  ["pre-wrap", "Wrap"]
]);

/** `text-overflow`. */
export const textOverflows = enumMap([
  ["ellipsis", "CharacterEllipsis"],
  ["clip", "Clip"]
]);

/** `text-decoration` and `text-decoration-line`. */
export const textDecorations = enumMap([
  ["none", "None"],
  ["underline", "Underline"],
  ["line-through", "Strikethrough"]
]);

/** `font-style`. */
export const fontStyles = enumMap([
  ["normal", "Normal"],
  ["italic", "Italic"],
  ["oblique", "Oblique"]
]);

/** `font-weight`: a keyword, a `var()`, or the named WinUI weight nearest a number. */
export function fontWeight(reader: Reader) {
  const word = reader.single();
  const isWordMissing = word === null;
  if (isWordMissing) {
    return null;
  }

  const fromVariable = reader.variable({
    token: word,
    kind: "FontWeight"
  });
  const hasFromVariable = fromVariable !== undefined;
  if (hasFromVariable) {
    return fromVariable;
  }

  const keyword = FONT_WEIGHT_KEYWORDS.get(word.toLowerCase());
  const hasKeyword = keyword !== undefined;
  if (hasKeyword) {
    return keyword;
  }

  const weight = parseNumber(word);
  const isWeightMissing = weight === null;
  if (isWeightMissing) {
    return reader.expectedToken({
      what: "normal, bold, or a weight from 1 to 1000",
      token: word
    });
  }

  let nearest: (typeof FONT_WEIGHTS)[number] = FONT_WEIGHTS[0];
  for (const candidate of FONT_WEIGHTS) {
    const isCloser = Math.abs(candidate.weight - weight) < Math.abs(nearest.weight - weight);
    if (isCloser) {
      nearest = candidate;
    }
  }

  return nearest.name;
}

/** `font-family`: a `var()`, or the comma list with generic families mapped to Windows fonts. */
export function fontFamily(reader: Reader) {
  const text = reader.declaration.value;
  const fromVariable = reader.variable({
    token: text,
    kind: "FontFamily"
  });
  const hasFromVariable = fromVariable !== undefined;
  if (hasFromVariable) {
    return fromVariable;
  }

  const names = splitCommas(text).map(name => {
    const unquoted = name.replace(/^(["'])(.*)\1$/u, "$2");
    return GENERIC_FAMILIES.get(unquoted.toLowerCase()) ?? unquoted;
  });
  return names.join(", ");
}

/** The setters of a line height in px, or of WinUI's own with 0. */
export function lineHeightSetters(height: string) {
  const heights = [setter({
    property: "LineHeight",
    value: height
  })];
  // LineHeight only fixes the line's height with this strategy.
  return height === "0" ? heights : [...heights, setter({
    property: "LineStackingStrategy",
    value: "BlockLineHeight"
  })];
}

/** `line-height`: `normal`, or a length in px (a multiple of the font size is `linesGroups`' to read). */
export function lineHeight(input: GroupInput) {
  const reader = input.reading("line-height");
  const word = reader.single();
  const height = word?.toLowerCase() === NORMAL ? "0" : word && reader.length(word);
  return height ? lineHeightSetters(height) : [];
}

/** `letter-spacing`: `normal`, or WinUI's own CharacterSpacing, a unitless number of thousandths of an em (px are `linesGroups`' to read). */
export function letterSpacing(reader: Reader) {
  const word = reader.single();
  const spacing = word?.toLowerCase() === NORMAL ? 0 : parseNumber(word ?? "");
  return spacing === null
    ? reader.expected("normal or a unitless number of thousandths of an em")
    : String(spacing);
}
