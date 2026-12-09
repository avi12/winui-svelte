import { type GroupInput, OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import type { Declaration } from "#src/css/translate/types.js";
import { selfAlignment, wrapAlignment } from "./wrap-alignment.ts";
import { claimWrappingCanvases } from "./wrap-canvas.ts";
import { CANVAS, isWrappingCanvas, WrapWord } from "./wrap-detect.ts";
import { readWrap, WRAP_TARGET, WrapDirection, writeWrap } from "./wrap-write.ts";
import type { Wrap, WrapAlign } from "./wrap-write.ts";
import { Reader } from "#src/css/parse/syntax/reader.js";
import { parseLength } from "#src/css/parse/math/values.js";

const WRAP = "flex-wrap";
const DIRECTION = "flex-direction";
const NO_WRAP = "nowrap";
const REVERSE_SUFFIX = "-reverse";
const ALIGN_CONTENT = "align-content";
const WRAP_WORDS: ReadonlySet<string> = new Set([NO_WRAP, ...Object.values(WrapWord)]);

/** The properties of a child that place it across its line; their values are the write targets. */
export const WrapSelf = {
  ALIGN: "align-self",
  JUSTIFY: "justify-self"
} as const;

/** A value of `WrapSelf`. */
export type WrapSelf = typeof WrapSelf[keyof typeof WrapSelf];

/** What a window does for a wrapping canvas: the seam of the write handler, so it runs under `node --test`. */
export interface WrapHost {
  /** Wraps the canvas's children; returns what undoes every write. */
  wrap(input: {
    control: object;
    wrap: Wrap;
  }): () => void;
  /** Marks a child for the canvas that holds it; returns what takes the mark off. */
  alignSelf(input: {
    control: object;
    property: WrapSelf;
    align: WrapAlign;
  }): () => void;
}

function gapOf({ input, property }: {
  input: GroupInput;
  property: "row-gap" | "column-gap";
}) {
  const declaration = input.computed.get(property);
  const word = declaration?.value.toLowerCase() ?? "normal";
  const isNormal = word === "normal";
  if (declaration === undefined || isNormal) {
    return 0;
  }

  const pixels = parseLength(word);
  const isUnusable = pixels === null;
  if (isUnusable) {
    new Reader(declaration, input.options).error(`${property}: a wrapping canvas takes a length in px (or 0)`);
  }

  return pixels;
}

function directionOf(input: GroupInput) {
  const declaration = input.computed.get(DIRECTION);
  const word = declaration?.value.toLowerCase() ?? WrapDirection.ROW;
  const isReversed = word.endsWith(REVERSE_SUFFIX);
  const axis = isReversed ? word.slice(0, -REVERSE_SUFFIX.length) : word;
  const direction = Object.values(WrapDirection).find(each => each === axis) ?? null;
  const isUnusable = declaration !== undefined && direction === null;
  if (isUnusable) {
    new Reader(declaration, input.options).error(`flex-direction: ${word}: a wrapping canvas takes row or column, or their -reverse`);
  }

  return direction === null ? null : {
    direction,
    isReversed
  };
}

// `align-content` has no other group to refuse it where nothing wraps.
function refuseLoneContent(input: GroupInput) {
  const isLone = input.computed.has(ALIGN_CONTENT) && !isWrappingCanvas(input);
  if (isLone) {
    input.reading(ALIGN_CONTENT).error("align-content has no WinUI meaning here (only a wrapping <canvas> reads it)");
  }
}

function lowerWrap(input: GroupInput) {
  refuseLoneContent(input);
  const reader = input.readers.get(WRAP);
  const word = reader?.declaration.value.toLowerCase() ?? NO_WRAP;
  const isNoWrap = word === NO_WRAP;
  if (reader === undefined || isNoWrap) {
    return [];
  }

  const isUnknown = !WRAP_WORDS.has(word);
  if (isUnknown) {
    reader.error(`flex-wrap: ${word} has no WinUI meaning (a <canvas> takes wrap, wrap-reverse or nowrap)`);
    return [];
  }

  const { elementType } = input.options;
  const isWrongType = elementType !== null && elementType !== CANVAS;
  if (isWrongType) {
    reader.error(`flex-wrap has no WinUI meaning on <${elementType}> (only a <canvas> wraps its children)`);
    return [];
  }

  const direction = directionOf(input);
  const alignment = wrapAlignment(input);
  const rowGap = gapOf({
    input,
    property: "row-gap"
  });
  const columnGap = gapOf({
    input,
    property: "column-gap"
  });
  const isUnusable = direction === null || alignment === null || rowGap === null || columnGap === null;
  return isUnusable ? [] : [{
    kind: OUTPUT_WRITE,
    target: WRAP_TARGET,
    value: writeWrap({
      ...direction,
      ...alignment,
      isCrossReversed: word === WrapWord.REVERSE,
      rowGap,
      columnGap
    })
  }];
}

// The built-in group sets the element's own alignment; a canvas parent reads this mark instead.
function lowerSelf(input: GroupInput) {
  return Object.values(WrapSelf).flatMap(property => {
    const value = input.computed.get(property)?.value;
    const isAligned = value !== undefined && selfAlignment(value) !== null;
    return isAligned ? [{
      kind: OUTPUT_WRITE,
      target: property,
      value
    }] : [];
  });
}

// `flex-flow` names a direction, a wrap or both, in either order; the built-in one keeps only a direction.
function expandFlow({ declaration, reader }: {
  declaration: Declaration;
  reader: Reader;
}) {
  const words = reader.words.map(word => word.toLowerCase());
  const direction = longhand({
    declaration,
    property: DIRECTION,
    value: words.find(word => !WRAP_WORDS.has(word)) ?? WrapDirection.ROW
  });
  // Without a wrap word the sheet need not opt into this group, so no `flex-wrap` may come of it.
  const wrap = words.find(word => WRAP_WORDS.has(word));
  return wrap === undefined ? [direction] : [direction, longhand({
    declaration,
    property: WRAP,
    value: wrap
  })];
}

/** `flex-wrap` on a <canvas>: its children placed in lines, by `flex-direction`, the gaps and the alignment. */
export function wrapGroups(host?: WrapHost) {
  claimWrappingCanvases();

  function selfWrite(property: WrapSelf) {
    return ({ control, value }: {
      control: object;
      value: string;
    }) => {
      const align = selfAlignment(value);
      const isMarkable = host !== undefined && align !== null;
      return isMarkable ? host.alignSelf({
        control,
        property,
        align
      }) : null;
    };
  }

  return [
    {
      members: [WRAP, "justify-content", "align-items", ALIGN_CONTENT],
      lower: lowerWrap,
      shorthands: new Map([["flex-flow", expandFlow]]),
      writes: {
        [WRAP_TARGET]({ control, value }) {
          const wrap = readWrap(value);
          const isWrappable = host !== undefined && wrap !== null;
          return isWrappable ? host.wrap({
            control,
            wrap
          }) : null;
        }
      }
    },
    {
      members: Object.values(WrapSelf),
      lower: lowerSelf,
      writes: {
        [WrapSelf.ALIGN]: selfWrite(WrapSelf.ALIGN),
        [WrapSelf.JUSTIFY]: selfWrite(WrapSelf.JUSTIFY)
      }
    }
  ] satisfies PropertyGroup[];
}
