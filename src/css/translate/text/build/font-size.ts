import { parseLength, parseVariable, splitSlash } from "#src/css/parse/math/values.js";
import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { BODY_FONT_SIZE } from "#src/css/translate/text/text-properties.js";
import type { Declaration } from "#src/css/translate/types.js";
import { systemFontSize } from "./system-fonts.ts";
import { fontSizeOfResource } from "./type-steps.ts";

/** The property that sets the size of a text. */
export const FONT_SIZE = "font-size";

/** The shorthand that sets it too. */
export const FONT = "font";

/**
 * CSS's size keywords in px, from the table browsers use for a `medium` of
 * 14px, which is WinUI's body text (a browser's is 16px).
 */
const SIZE_KEYWORDS: ReadonlyMap<string, number> = new Map([
  ["xx-small", 9],
  ["x-small", 10],
  ["small", 12],
  ["medium", BODY_FONT_SIZE],
  ["large", 17],
  ["x-large", 21],
  ["xx-large", 28],
  ["xxx-large", 42]
]);

/** The keywords that take the size around the element and change it. */
export const RELATIVE_SIZES: ReadonlySet<string> = new Set(["smaller", "larger"]);

function sizeOfKeyword(word: string) {
  return SIZE_KEYWORDS.get(word.toLowerCase());
}

/** A size with its keyword written in px; any other as it is. */
export function sizeValue(size: string) {
  const pixels = sizeOfKeyword(size);
  return pixels === undefined ? size : `${pixels}px`;
}

/** `font-size`: a size keyword as its px. */
export function expandFontSize({ declaration }: ExpansionInput) {
  return [longhand({
    declaration,
    property: FONT_SIZE,
    value: sizeValue(declaration.value.trim())
  })];
}

/** The px a size is: a length, a keyword or a step of WinUI's type ramp; null for one only the running app knows. */
export function pixelsOfSize(value: string) {
  const reference = parseVariable(value);
  const fromResource = reference === null ? null : fontSizeOfResource(reference.name);
  return parseLength(value) ?? sizeOfKeyword(value) ?? fromResource;
}

// The size in a `font` shorthand: a system font's, a step's of the type ramp, or the word before the slash.
function sizeInFont(words: readonly string[]) {
  const [first = ""] = words;
  const isOneWord = words.length === 1;
  if (isOneWord) {
    return systemFontSize(first) ?? pixelsOfSize(first);
  }

  for (const word of words) {
    const pixels = pixelsOfSize(splitSlash(word)[0] ?? "");
    const isSize = pixels !== null;
    if (isSize) {
      return pixels;
    }
  }

  return null;
}

/** The px a `font-size` or `font` declaration gives a text, or null where only the running app knows. */
export function fontSizeIn({ declaration, words }: {
  declaration: Declaration;
  words: readonly string[];
}) {
  return declaration.property === FONT ? sizeInFont(words) : pixelsOfSize(declaration.value.trim());
}
