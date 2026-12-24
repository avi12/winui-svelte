import { parseNumber, parseVariable, splitSlash, splitWords } from "#src/css/parse/math/values.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { CONTROL_KEYWORDS } from "#src/css/translate/text/text-control-properties.js";
import { fontStyles, NORMAL } from "#src/css/translate/text/text-properties.js";
import { FONT_SIZE, pixelsOfSize, RELATIVE_SIZES, sizeValue } from "./font-size.ts";
import { FONT_STRETCH } from "./font-stretch.ts";
import { isObliqueAngle, styleKeyword } from "./font-style.ts";
import { SYSTEM_FONT_FAMILY, systemFontResource } from "./system-fonts.ts";

const FONT_STYLE = "font-style";
const FONT_WEIGHT = "font-weight";
const FONT_FAMILY = "font-family";
const FONT_VARIANT_CAPS = "font-variant-caps";
const SMALL_CAPS = "small-caps";
const WEIGHT_WORDS: ReadonlySet<string> = new Set(["bold", "bolder", "lighter"]);
const AROUND_SLASH = /\s*\/\s*/gu;
const SYNTAX = "[style] [small-caps] [weight] [stretch] size[/line-height] family, a system font (caption, menu, message-box...) or var(--type-body)";

type Longhands = Map<string, string>;

// The longhand of a word before the size, or undefined for a word that is none.
function longhandOf(word: string) {
  const isWeight = WEIGHT_WORDS.has(word) || parseNumber(word) !== null;
  if (isWeight) {
    return FONT_WEIGHT;
  }

  const isStyle = fontStyles.has(word) || isObliqueAngle(word);
  if (isStyle) {
    return FONT_STYLE;
  }

  const isStretch = CONTROL_KEYWORDS.get(FONT_STRETCH)?.choices.has(word) === true;
  if (isStretch) {
    return FONT_STRETCH;
  }

  return word === SMALL_CAPS ? FONT_VARIANT_CAPS : undefined;
}

// The words before the size, by longhand, over the style and weight a `font` puts back to normal; null after an error.
function leadingLonghands({ reader, words }: {
  reader: Reader;
  words: readonly string[];
}) {
  const listed = new Map<string, string[]>();
  for (const word of words.filter(each => each !== NORMAL)) {
    const property = longhandOf(word);
    const isUnknown = property === undefined;
    if (isUnknown) {
      return reader.expectedToken({
        what: SYNTAX,
        token: word
      });
    }

    listed.set(property, [...listed.get(property) ?? [], word]);
  }

  const styleWords = listed.get(FONT_STYLE) ?? [NORMAL];
  return new Map([
    [FONT_WEIGHT, NORMAL],
    ...[...listed].map(([property, values]) => [property, values.join(" ")] as const),
    [FONT_STYLE, styleKeyword({
      words: styleWords,
      reader
    })]
  ]);
}

// Where the size is: a size in px or a keyword, or else a word that only the elements around or the running app give one.
function indexOfSize(words: readonly string[]) {
  const sizes = words.map(word => splitSlash(word)[0] ?? "");
  const iKnown = sizes.findIndex(size => pixelsOfSize(size) !== null);
  const isKnown = iKnown !== -1;
  return isKnown ? iKnown : sizes.findIndex(size => RELATIVE_SIZES.has(size.toLowerCase()) || parseVariable(size) !== null);
}

function systemFontLonghands(resource: string) {
  return new Map([
    [FONT_STYLE, NORMAL],
    [FONT_WEIGHT, NORMAL],
    [FONT_SIZE, `var(${resource})`],
    [FONT_FAMILY, SYSTEM_FONT_FAMILY]
  ]) satisfies Longhands;
}

function writtenLonghands(reader: Reader) {
  const words = splitWords(reader.declaration.value.replaceAll(AROUND_SLASH, "/"));
  const iSize = indexOfSize(words);
  const isSizeMissing = iSize === -1;
  if (isSizeMissing) {
    return reader.expected(SYNTAX);
  }

  const longhands = leadingLonghands({
    reader,
    words: words.slice(0, iSize).map(word => word.toLowerCase())
  });
  const [size = "", lineHeight] = splitSlash(words[iSize] ?? "");
  longhands?.set(FONT_SIZE, sizeValue(size));
  const hasLineHeight = lineHeight !== undefined;
  if (hasLineHeight) {
    longhands?.set("line-height", lineHeight);
  }

  const family = words.slice(iSize + 1).join(" ");
  const hasFamily = family !== "";
  if (hasFamily) {
    longhands?.set(FONT_FAMILY, family);
  }

  return longhands;
}

/**
 * The `font` shorthand: a system font keyword, or [style] [small-caps] [weight]
 * [stretch] size[/line-height] family. A style and a weight it leaves out go
 * back to normal, as in CSS.
 */
export function expandFontShorthand({ declaration, reader }: ExpansionInput) {
  const resource = systemFontResource(declaration.value.trim());
  const longhands = resource === undefined ? writtenLonghands(reader) : systemFontLonghands(resource);
  return [...longhands ?? []].map(([property, value]) => longhand({
    declaration,
    property,
    value
  }));
}
