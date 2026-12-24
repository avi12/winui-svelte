import type { Declaration } from "#src/css/translate/types.js";
import { parseLength, parseVariable } from "#src/css/parse/math/values.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";

export const MAX_BOX_VALUES = 4;

export const MAX_PAIR_VALUES = 2;

/** CSS's thin, medium and thick, in pixels. */
export const BORDER_WIDTH_WORDS: ReadonlyMap<string, string> = new Map([
  ["thin", "1px"],
  ["medium", "3px"],
  ["thick", "5px"]
]);

const DEFAULT_BORDER_WIDTH = "medium";

const SOLID = "solid";

const BORDER_STYLES = new Set(["none", SOLID, "hidden"]);

const UNSUPPORTED_BORDER_STYLES = new Set(["dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);

/** A declaration that is `declaration` with another property and value: the longhand a shorthand expands to. */
export function longhand({ declaration, property, value }: {
  declaration: Declaration;
  property: string;
  value: string;
}) {
  return {
    ...declaration,
    property,
    value
  };
}

// CSS's one-to-four value box: top, right, bottom, left (or the four corners).
function box(values: string[]) {
  const [first, second = first, third = first, fourth = second] = values;
  const isCounted = values.length >= 1 && values.length <= MAX_BOX_VALUES;
  const isComplete = first !== undefined && second !== undefined && third !== undefined && fourth !== undefined;
  const isBox = isCounted && isComplete;
  return isBox ? [first, second, third, fourth] : null;
}

/** Whether a shorthand is a single var() call. */
export function isWholeVariable(declaration: Declaration) {
  return parseVariable(declaration.value) !== null;
}

/** A CSS one-to-four value box (top right bottom left) as a longhand per name. */
export function expandBox({ declaration, names, reader, template }: {
  declaration: Declaration;
  names: readonly string[];
  reader: Reader;
  template(name: string): string;
}) {
  const values = box(reader.words);
  const isValuesMissing = values === null;
  if (isValuesMissing) {
    reader.expected("one to four values");
    return [];
  }

  return names.map((name, index) => longhand({
    declaration,
    property: template(name),
    value: values[index] ?? ""
  }));
}

/**
 * The width, style and color of a border or an outline, in any order; null
 * after an error. A width keyword is in pixels, and a missing width is CSS's
 * `medium`.
 */
export function readLineWords({ reader, styles }: {
  reader: Reader;
  styles: ReadonlySet<string>;
}) {
  let width = DEFAULT_BORDER_WIDTH;
  let style = "";
  let color: string | null = null;
  for (const word of reader.words) {
    const lower = word.toLowerCase();
    const isWidth = parseLength(word) !== null || BORDER_WIDTH_WORDS.has(lower);
    if (UNSUPPORTED_BORDER_STYLES.has(lower)) {
      return reader.error(`${reader.declaration.property}: ${lower} has no WinUI meaning (WinUI draws solid lines only; use solid or none)`);
    }

    if (styles.has(lower)) {
      style = lower;
    } else if (isWidth) {
      width = lower;
    } else if (color === null) {
      color = word;
    } else {
      return reader.expected("[width] [style] [color]");
    }
  }

  const isStyleMissing = style === "";
  if (isStyleMissing) {
    return reader.expected(`a style (${[...styles].join(", ")})`);
  }

  return {
    width: BORDER_WIDTH_WORDS.get(width) ?? width,
    style,
    color
  };
}

/** Expands a border shorthand. */
export function expandBorder({ declaration, reader, sideNames }: {
  declaration: Declaration;
  reader: Reader;
  sideNames: readonly string[];
}) {
  const words = readLineWords({
    reader,
    styles: BORDER_STYLES
  });
  const isWordsMissing = words === null;
  if (isWordsMissing) {
    return [];
  }

  // As CSS computes it, a side with no line has no width, so the style of one side is never the others'.
  const isHidden = words.style !== SOLID;
  const isWholeBorder = sideNames.length === MAX_BOX_VALUES;
  const widths = sideNames.map(side => longhand({
    declaration,
    property: `border-${side}-width`,
    value: isHidden ? "0" : words.width
  }));
  const rest = isHidden && !isWholeBorder ? [] : [longhand({
    declaration,
    property: "border-style",
    value: words.style
  })];
  const colors = words.color === null ? [] : [longhand({
    declaration,
    property: "border-color",
    value: words.color
  })];
  return [...widths, ...rest, ...colors];
}
