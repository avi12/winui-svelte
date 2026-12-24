import { parseDegrees } from "#src/css/parse/math/angles.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { NORMAL } from "#src/css/translate/text/text-properties.js";

const OBLIQUE = "oblique";
const OBLIQUE_WORDS = 2;

/** Whether a word is the angle of an `oblique`. */
export function isObliqueAngle(word: string) {
  return word !== "0" && parseDegrees(word) !== null;
}

/**
 * A `font-style` as the one keyword WinUI takes: an `oblique` with an angle is
 * Oblique, with a warning, since WinUI slants a text at its own angle, and one
 * of 0deg is upright. A slant to the left is left as written, for the table to
 * refuse.
 */
export function styleKeyword({ words, reader }: {
  words: readonly string[];
  reader: Reader;
}) {
  const [style = "", angle = ""] = words;
  const degrees = parseDegrees(angle);
  const isAngled = words.length === OBLIQUE_WORDS && style.toLowerCase() === OBLIQUE && degrees !== null;
  const isLeftward = isAngled && degrees < 0;
  const isKept = !isAngled || isLeftward;
  if (isKept) {
    return words.join(" ");
  }

  const isUpright = degrees === 0;
  if (isUpright) {
    return NORMAL;
  }

  reader.warn(`${reader.declaration.property}: WinUI slants an oblique text at its own angle, so ${angle} is not read`);
  return OBLIQUE;
}

/** `font-style`: normal, italic, or oblique with or without an angle. */
export function expandFontStyle({ declaration, reader }: ExpansionInput) {
  return [longhand({
    declaration,
    property: "font-style",
    value: styleKeyword({
      words: reader.words,
      reader
    })
  })];
}
