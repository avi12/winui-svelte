import { splitCommas, splitWords } from "#src/css/parse/math/values.js";
import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import type { Expansion } from "#src/css/translate/engine/property-kit.js";
import { expandDeclaration } from "#src/css/translate/shorthand/shorthands.js";
import { type Declaration, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { BOX_MEMBERS, Flip, writeFallbacks } from "./anchored-box.ts";
import type { BoxMember, Fallback } from "./anchored-box.ts";
import { AnchorValueError, anchorWordOf, isAnchorValue } from "./anchor-expression.ts";
import { positionArea } from "./position-area.ts";

// The build's reading of an element placed by an anchor: every `anchor()` a
// sum, every area its lines and every fallback the values it stands for.

const AREA = "position-area";
const FALLBACKS = "position-try-fallbacks";
const POSITION_TRY = "position-try";
const TRY_ORDER = "position-try-order";
const NONE = "none";
const FLIPS = new Map<string, Flip>([
  ["flip-block", Flip.BLOCK],
  ["flip-y", Flip.BLOCK],
  ["flip-inline", Flip.INLINE],
  ["flip-x", Flip.INLINE],
  ["flip-start", Flip.START]
]);
const ORDERS = new Map([
  ["normal", "normal"],
  ["most-width", "most-width"],
  ["most-inline-size", "most-width"],
  ["most-height", "most-height"],
  ["most-block-size", "most-height"]
]);
// The names the property had before
const VISIBILITIES = new Map([["anchor-visible", "anchors-visible"], ["anchor-valid", "anchors-valid"]]);
const VISIBILITY = "position-visibility";
const CUSTOM = /^--[\w-]+$/u;

/** The `@position-try` rules of a sheet, by name. */
export type PositionTries = ReadonlyMap<string, readonly Declaration[]>;

interface Reading {
  readonly options: LowerOptions;
  readonly extra: ReadonlyMap<string, Expansion>;
  readonly tries: PositionTries;
}

function isBoxMember(property: string): property is BoxMember {
  return BOX_MEMBERS.some(member => member === property);
}

function report({ options, declaration, message }: {
  options: LowerOptions;
  declaration: Declaration;
  message: string;
}) {
  options.report({
    severity: SEVERITY_ERROR,
    message: `${declaration.property}: ${message}`,
    position: declaration.at
  });
}

// `position-try: most-height flip-block, --above` is its order and its fallbacks.
function expandTry(declaration: Declaration) {
  const [first = ""] = splitWords(declaration.value);
  const hasOrder = ORDERS.has(first.toLowerCase());
  return [
    {
      ...declaration,
      property: TRY_ORDER,
      value: hasOrder ? first : "normal"
    },
    {
      ...declaration,
      property: FALLBACKS,
      value: hasOrder ? declaration.value.trim().slice(first.length).trim() : declaration.value
    }
  ];
}

function measuredValue({ options, declaration }: {
  options: LowerOptions;
  declaration: Declaration;
}) {
  const { property, value } = declaration;
  if (!isBoxMember(property)) {
    report({
      options,
      declaration,
      message: "anchor() and anchor-size() have no WinUI meaning here (the insets, sizes and margins of an absolute element take them)"
    });
    return [];
  }

  try {
    return [{
      ...declaration,
      value: anchorWordOf({
        property,
        value
      })
    }];
  } catch (error) {
    if (!(error instanceof AnchorValueError)) {
      throw error;
    }

    report({
      options,
      declaration,
      message: `"${value}": ${error.message}`
    });
    return [];
  }
}

function areaValue({ options, declaration }: {
  options: LowerOptions;
  declaration: Declaration;
}) {
  const area = positionArea(declaration.value);
  if (area === null) {
    report({
      options,
      declaration,
      message: `expected one or two words of an area, such as bottom, top span-right or center, found "${declaration.value}"`
    });
    return [];
  }

  return [{
    ...declaration,
    value: area
  }];
}

// One longhand with its area or its anchors read; the others stay as they are.
function readLonghand({ options, declaration }: {
  options: LowerOptions;
  declaration: Declaration;
}) {
  const isArea = declaration.property === AREA;
  if (isArea) {
    return areaValue({
      options,
      declaration
    });
  }

  return isAnchorValue(declaration.value) ? measuredValue({
    options,
    declaration
  }) : [declaration];
}

// The values a @position-try rule gives, each read as one of the element's own would be.
function customValues({ reading, name, declaration }: {
  reading: Reading;
  name: string;
  declaration: Declaration;
}) {
  const written = reading.tries.get(name);
  if (written === undefined) {
    report({
      options: reading.options,
      declaration,
      message: `no @position-try ${name} is in this <style>`
    });
    return new Map<string, string>();
  }

  const values = new Map<string, string>();
  const longhands = written.flatMap(own => expandDeclaration({
    declaration: own,
    options: reading.options,
    extra: reading.extra
  })).flatMap(own => readLonghand({
    options: reading.options,
    declaration: own
  }));
  for (const longhand of longhands) {
    if (isBoxMember(longhand.property)) {
      values.set(longhand.property, longhand.value);
    } else {
      report({
        options: reading.options,
        declaration: longhand,
        message: "has no meaning in @position-try, which sets the insets, sizes, margins, alignment, position-anchor and position-area"
      });
    }
  }

  return values;
}

function readFallback({ reading, text, declaration }: {
  reading: Reading;
  text: string;
  declaration: Declaration;
}) {
  const words = splitWords(text);
  const flips = words.flatMap(word => FLIPS.get(word.toLowerCase()) ?? []);
  const names = words.filter(word => CUSTOM.test(word));
  const isTurn = words.length > 0 && flips.length + names.length === words.length && names.length <= 1;
  if (isTurn) {
    const [name] = names;
    return {
      flips,
      values: name === undefined ? new Map() : customValues({
        reading,
        name,
        declaration
      })
    } satisfies Fallback;
  }

  const area = positionArea(text);
  if (area === null) {
    report({
      options: reading.options,
      declaration,
      message: `expected flip-block, flip-inline, flip-start, an area or the --name of a @position-try, found "${text}"`
    });
    return null;
  }

  return {
    flips: [],
    values: new Map([[AREA, area]])
  } satisfies Fallback;
}

function fallbackValue({ reading, declaration }: {
  reading: Reading;
  declaration: Declaration;
}) {
  const isNone = declaration.value.trim().toLowerCase() === NONE;
  const fallbacks = isNone ? [] : splitCommas(declaration.value).flatMap(text => readFallback({
    reading,
    text,
    declaration
  }) ?? []);
  return {
    ...declaration,
    value: writeFallbacks(fallbacks)
  };
}

/** The longhands of a rule with everything that is about an anchor in the words a window reads. */
export function anchoredLonghands({ longhands, ...reading }: Reading & {
  longhands: readonly Declaration[];
}) {
  return longhands.flatMap(longhand => longhand.property === POSITION_TRY ? expandTry(longhand) : [longhand]).flatMap(declaration => {
    const { property, value } = declaration;
    if (property === FALLBACKS) {
      return [fallbackValue({
        reading,
        declaration
      })];
    }

    const words = new Map([[TRY_ORDER, ORDERS], [VISIBILITY, VISIBILITIES]]).get(property);
    const hasWords = words !== undefined;
    return hasWords ? [{
      ...declaration,
      value: words.get(value.trim().toLowerCase()) ?? value
    }] : readLonghand({
      options: reading.options,
      declaration
    });
  });
}
