import { parseLength, parseNumber } from "#src/css/parse/math/values.js";
import { setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import type { Rule } from "#src/css/translate/types.js";
import { BODY_FONT_SIZE, letterSpacing, lineHeight, lineHeightSetters, textDecorations } from "./text-properties.ts";

// The values of the built-in text properties that take more than one word of
// the table to read: a line height or a letter spacing that is a share of the
// font size the element has in the end, and several decoration lines at once.

const LINE_HEIGHT = "line-height";
const LETTER_SPACING = "letter-spacing";
const DECORATION_LINE = "text-decoration-line";
const LINE_HEIGHT_DIGITS = 2;

/** WinUI's CharacterSpacing counts thousandths of the font size. */
export const SPACING_UNITS = 1000;

// The size the element's own declarations give it; the build checked that one of its rules says it in px.
function fontSizeOf(input: GroupInput) {
  return parseLength(input.computed.get("font-size")?.value ?? "") ?? BODY_FONT_SIZE;
}

function sizedLineHeight(input: GroupInput) {
  const multiple = parseNumber(input.reading(LINE_HEIGHT).declaration.value.trim());
  return multiple ? lineHeightSetters(String(Number((multiple * fontSizeOf(input)).toFixed(LINE_HEIGHT_DIGITS)))) : lineHeight(input);
}

function sizedLetterSpacing(input: GroupInput) {
  const reader = input.reading(LETTER_SPACING);
  const pixels = parseLength(reader.declaration.value.trim());
  const spacing = pixels ? String(Math.round(pixels / fontSizeOf(input) * SPACING_UNITS)) : letterSpacing(reader);
  return spacing === null ? [] : [setter({
    property: "CharacterSpacing",
    value: spacing
  })];
}

function decorationLines(input: GroupInput) {
  const reader = input.reading(DECORATION_LINE);
  const lines = reader.words.map(word => reader.keyword({
    token: word,
    choices: textDecorations
  }));
  return reader.hasFailed ? [] : [setter({
    property: "TextDecorations",
    value: lines.join()
  })];
}

/** Whether a rule says a line height or a letter spacing by the font size, or draws two lines at once. */
export function usesTextLines(rule: Rule) {
  return rule.declarations.some(({ property, value }) => {
    const isMultiple = property === LINE_HEIGHT && Boolean(parseNumber(value));
    const isShare = property === LETTER_SPACING && Boolean(parseLength(value));
    const isTwoLines = property === DECORATION_LINE && value.trim().includes(" ");
    return isMultiple || isShare || isTwoLines;
  });
}

/** The groups that read `line-height`, `letter-spacing` and `text-decoration-line` in full, in place of the built-in ones. */
export function textLinesGroups() {
  return [
    {
      members: [LINE_HEIGHT],
      replaces: [LINE_HEIGHT],
      lower: sizedLineHeight
    },
    {
      members: [LETTER_SPACING],
      property: "CharacterSpacing",
      replaces: [LETTER_SPACING],
      lower: sizedLetterSpacing
    },
    {
      members: [DECORATION_LINE],
      property: "TextDecorations",
      replaces: [DECORATION_LINE],
      lower: decorationLines
    }
  ] satisfies PropertyGroup[];
}
