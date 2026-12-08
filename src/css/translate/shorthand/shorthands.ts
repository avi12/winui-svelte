import type { Expansion, ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { expandBorder, expandBox, isWholeVariable, longhand, MAX_PAIR_VALUES } from "./line-shorthands.ts";
import { parseLength, splitSlash } from "#src/css/parse/math/values.js";
import type { Declaration } from "#src/css/translate/types.js";
import { Reader } from "#src/css/parse/syntax/reader.js";
import { CORNERS, SIDES } from "#src/css/translate/layout/box-properties.js";
import type { LowerOptions } from "#src/css/parse/syntax/reader.js";

export { expandBox, longhand, MAX_BOX_VALUES, readLineWords } from "./line-shorthands.ts";

const FONT_STYLES = new Set(["normal", "italic", "oblique"]);

const FONT_WEIGHT_WORDS = new Set(["normal", "bold", "bolder", "lighter"]);

const IMAGE_OR_GRADIENT = /^(url|image|image-set|(repeating-)?(linear|radial|conic)-gradient)\(/iu;

// The shorthands whose whole value may be one var() to a WinUI Thickness or
// CornerRadius: not expanded.
const WHOLE_VARIABLE_SHORTHANDS = new Set(["margin", "padding", "border-width", "border-radius"]);

function expandBackground({ declaration, reader }: ExpansionInput) {
  const word = reader.single();
  const isWordMissing = word === null;
  if (isWordMissing) {
    return [];
  }

  const isImageOrGradient = IMAGE_OR_GRADIENT.test(word);
  if (isImageOrGradient) {
    return [longhand({
      declaration,
      property: "background-image",
      value: word
    })];
  }

  const value = word.toLowerCase() === "none" ? "transparent" : word;
  return [longhand({
    declaration,
    property: "background-color",
    value
  })];
}

/** `font`: [style] [weight] size[/line-height] family, as its longhands. */
export function expandFont({ declaration, reader }: ExpansionInput) {
  const words = reader.words;
  const sizeIndex = words.findIndex(word => parseLength(splitSlash(word)[0] ?? "") !== null);
  const isSizeMissing = sizeIndex === -1;
  if (isSizeMissing) {
    reader.expected("[style] [weight] size[/line-height] family");
    return [];
  }

  const result: Declaration[] = [];
  for (const word of words.slice(0, sizeIndex)) {
    const lower = word.toLowerCase();
    const isStyle = FONT_STYLES.has(lower);
    const isWeight = FONT_WEIGHT_WORDS.has(lower) || /^\d+$/u.test(word);
    if (isStyle) {
      result.push(
        longhand({
          declaration,
          property: "font-style",
          value: lower
        })
      );
    } else if (isWeight) {
      result.push(
        longhand({
          declaration,
          property: "font-weight",
          value: lower
        })
      );
    }
  }

  const [size = "", lineHeight] = splitSlash(words[sizeIndex] ?? "");
  result.push(
    longhand({
      declaration,
      property: "font-size",
      value: size
    })
  );

  const hasLineHeight = lineHeight !== undefined;
  if (hasLineHeight) {
    result.push(
      longhand({
        declaration,
        property: "line-height",
        value: lineHeight
      })
    );
  }

  const family = words.slice(sizeIndex + 1).join(" ");
  const hasFamily = family !== "";
  if (hasFamily) {
    result.push(
      longhand({
        declaration,
        property: "font-family",
        value: family
      })
    );
  }

  return result;
}

/** Expands a shorthand of one or two values into its two longhands (the second defaults to the first). */
export function expandPair({ declaration, reader, names }: {
  declaration: Declaration;
  reader: Reader;
  names: readonly [string, string];
}) {
  const [first, second] = reader.words;
  const isValid = first !== undefined && reader.words.length <= MAX_PAIR_VALUES;
  if (!isValid) {
    reader.expected("one or two values");
    return [];
  }

  return [
    longhand({
      declaration,
      property: names[0],
      value: first
    }),
    longhand({
      declaration,
      property: names[1],
      value: second ?? first
    })
  ];
}

// `2`, `span 2`, or `2 / 4`, `2 / span 2`: a start and an end line.
function expandLines({ declaration, reader, axis }: {
  declaration: Declaration;
  reader: Reader;
  axis: "column" | "row";
}) {
  const [start, end, ...rest] = splitSlash(declaration.value);
  const isValid = start !== undefined && start !== "" && rest.length === 0;
  if (!isValid) {
    reader.expected("a line, `span n`, or `start / end`");
    return [];
  }

  const startDeclaration = longhand({
    declaration,
    property: `grid-${axis}-start`,
    value: start
  });
  return end === undefined
    ? [startDeclaration]
    : [startDeclaration, longhand({
      declaration,
      property: `grid-${axis}-end`,
      value: end
    })];
}

// `grid-area: row-start / column-start / row-end / column-end`; a missing end is
// the line it starts at, so `grid-area: 2 / 3` is the cell in row 2, column 3.
function expandRadius({ declaration, reader }: ExpansionInput) {
  const isElliptical = declaration.value.includes("/");
  if (isElliptical) {
    reader.error("border-radius: elliptical corners (a / b) have no WinUI meaning; a CornerRadius is circular");
    return [];
  }

  return expandBox({
    declaration,
    names: CORNERS,
    reader,
    template: name => `border-${name}-radius`
  });
}

function expandFlow({ declaration, reader }: ExpansionInput) {
  const [direction = ""] = reader.words;
  return [longhand({
    declaration,
    property: "flex-direction",
    value: direction
  })];
}

function sideExpansion(side: (typeof SIDES)[number]) {
  function expandSide({ declaration, reader }: ExpansionInput) {
    return expandBorder({
      declaration,
      reader,
      sideNames: [side]
    });
  }

  return [`border-${side}`, expandSide] as const;
}

// Logical properties, for the left-to-right, top-to-bottom writing mode WinUI
// lays out in: the inline axis is horizontal and the block axis vertical.
const expansions = new Map<string, Expansion>([
  ["margin", ({ declaration, reader }) => expandBox({
    declaration,
    names: SIDES,
    reader,
    template: name => `margin-${name}`
  })],
  ["padding", ({ declaration, reader }) => expandBox({
    declaration,
    names: SIDES,
    reader,
    template: name => `padding-${name}`
  })],
  [
    "border-width",
    ({ declaration, reader }) => expandBox({
      declaration,
      names: SIDES,
      reader,
      template: name => `border-${name}-width`
    })
  ],
  ["border-radius", expandRadius],
  ["border", ({ declaration, reader }) => expandBorder({
    declaration,
    reader,
    sideNames: SIDES
  })],
  ...SIDES.map(sideExpansion),
  ["background", expandBackground],
  ["font", expandFont],
  ["gap", ({ declaration, reader }) => expandPair({
    declaration,
    reader,
    names: ["row-gap", "column-gap"]
  })],
  ["overflow", ({ declaration, reader }) => expandPair({
    declaration,
    reader,
    names: ["overflow-x", "overflow-y"]
  })],
  ["place-self", ({ declaration, reader }) => expandPair({
    declaration,
    reader,
    names: ["align-self", "justify-self"]
  })],
  ["grid-column", ({ declaration, reader }) => expandLines({
    declaration,
    reader,
    axis: "column"
  })],
  ["grid-row", ({ declaration, reader }) => expandLines({
    declaration,
    reader,
    axis: "row"
  })],
  ["flex-flow", expandFlow]
]);

/**
 * Expands a CSS shorthand into the longhands the property table lowers
 * (margin into its four sides, border into width, style and color...). A
 * shorthand whose whole value is one `var(--name)` stays as it is: the
 * resource holds the complete value (a Thickness, a CornerRadius).
 */
export function expandDeclaration({ declaration, options, extra = new Map() }: {
  declaration: Declaration;
  options: LowerOptions;
  /** The shorthands of the groups an app opted into, and the build's; one refines a built-in of its name (`font`). */
  extra?: ReadonlyMap<string, Expansion>;
}) {
  const expansion = extra.get(declaration.property) ?? expansions.get(declaration.property);
  const isExpansionMissing = expansion === undefined;
  if (isExpansionMissing) {
    return [declaration];
  }

  const shouldKeepVariable = WHOLE_VARIABLE_SHORTHANDS.has(declaration.property) && isWholeVariable(declaration);
  if (shouldKeepVariable) {
    return [declaration];
  }

  const reader = new Reader(declaration, options);
  return expansion({
    declaration,
    reader
  });
}
