import type { GroupInput, PropertyGroup } from "./property-kit.ts";
import { longhand } from "./shorthands.ts";
import type { Declaration } from "./types.ts";
import { CANVAS, claimWrappingCanvases } from "./wrap-canvas.ts";
import { readWrap, WRAP_TARGET, WrapDirection, writeWrap } from "./wrap-write.ts";
import type { Wrap } from "./wrap-write.ts";
import { Reader } from "#src/css/parse/reader.js";
import { parseLength } from "#src/css/parse/values.js";

const WRAP = "flex-wrap";
const DIRECTION = "flex-direction";
const NO_WRAP = "nowrap";
const WRAPPING = "wrap";
const WRAP_WORDS: ReadonlySet<string> = new Set([NO_WRAP, WRAPPING, "wrap-reverse"]);

/** What a window does for a wrapping canvas: the seam of the write handler, so it runs under `node --test`. */
export interface WrapHost {
  /** Wraps the canvas's children; returns what undoes every write. */
  wrap(input: {
    control: object;
    wrap: Wrap;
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
  const direction = Object.values(WrapDirection).find(each => each === word) ?? null;
  const isUnusable = declaration !== undefined && direction === null;
  if (isUnusable) {
    new Reader(declaration, input.options).error(`flex-direction: ${word}: a wrapping canvas takes row or column`);
  }

  return direction;
}

function lowerWrap(input: GroupInput) {
  const reader = input.reading(WRAP);
  const word = reader.declaration.value.toLowerCase();
  const isNoWrap = word === NO_WRAP;
  if (isNoWrap) {
    return [];
  }

  const isUnknown = word !== WRAPPING;
  if (isUnknown) {
    reader.error(`flex-wrap: ${word} has no WinUI meaning (a <canvas> takes wrap or nowrap)`);
    return [];
  }

  const { elementType } = input.options;
  const isWrongType = elementType !== null && elementType !== CANVAS;
  if (isWrongType) {
    reader.error(`flex-wrap has no WinUI meaning on <${elementType}> (only a <canvas> wraps its children)`);
    return [];
  }

  const direction = directionOf(input);
  const rowGap = gapOf({
    input,
    property: "row-gap"
  });
  const columnGap = gapOf({
    input,
    property: "column-gap"
  });
  const isUnusable = direction === null || rowGap === null || columnGap === null;
  return isUnusable ? [] : [{
    kind: "write" as const,
    target: WRAP_TARGET,
    value: writeWrap({
      direction,
      rowGap,
      columnGap
    })
  }];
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

/** `flex-wrap` on a <canvas>: its children placed in lines, by the row or column `flex-direction` and the gaps. */
export function wrapGroups(host?: WrapHost) {
  claimWrappingCanvases();
  return [{
    members: [WRAP],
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
  }] satisfies PropertyGroup[];
}
