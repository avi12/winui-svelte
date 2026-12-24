import { splitWords } from "#src/css/parse/math/values.js";

// `position-area`: which of the nine cells around an anchor a box is in. The
// build writes it as the four lines the cells are between: 0 is the canvas's
// near edge, 1 and 2 are the anchor's edges, and 3 is the canvas's far edge.

type Lines = readonly [number, number];

const NEAR = 0;
const ANCHOR_START = 1;
const ANCHOR_END = 2;
const FAR = 3;
const ALL: Lines = [NEAR, FAR];
const CENTER: Lines = [ANCHOR_START, ANCHOR_END];
const START: Lines = [NEAR, ANCHOR_START];
const END: Lines = [ANCHOR_END, FAR];
const SPAN_START: Lines = [NEAR, ANCHOR_END];
const SPAN_END: Lines = [ANCHOR_START, FAR];
const LOGICAL = /^(span-)?(?:self-)?(?:(x|y|block|inline)-)?(start|end)$/u;
const PHYSICAL = /^(span-)?(top|bottom|left|right)$/u;
const VERTICAL_AXES: ReadonlySet<string> = new Set(["y", "block", "top", "bottom"]);
const FAR_WORDS: ReadonlySet<string> = new Set(["end", "bottom", "right"]);
const NONE = "none";
const MAX_WORDS = 2;

interface AreaWord {
  readonly lines: Lines;
  /** The axis the word names, or null for one that is said of either. */
  readonly isVertical: boolean | null;
}

function linesOf({ isSpan, isFar }: {
  isSpan: boolean;
  isFar: boolean;
}) {
  if (isSpan) {
    return isFar ? SPAN_END : SPAN_START;
  }

  return isFar ? END : START;
}

function readWord(word: string) {
  const isCenter = word === "center";
  const isAll = word === "span-all";
  if (isCenter || isAll) {
    return {
      lines: isCenter ? CENTER : ALL,
      isVertical: null
    } satisfies AreaWord;
  }

  const physical = PHYSICAL.exec(word);
  const [, span, axis, edge = axis] = physical ?? LOGICAL.exec(word) ?? [];
  const isKnown = edge !== undefined;
  return isKnown ? {
    lines: linesOf({
      isSpan: span !== undefined,
      isFar: FAR_WORDS.has(edge)
    }),
    isVertical: axis === undefined ? null : VERTICAL_AXES.has(axis)
  } satisfies AreaWord : null;
}

/**
 * A `position-area` as `rowFrom rowTo columnFrom columnTo`; null for a value
 * that is none. A word of one axis alone spans the other, and a word of either
 * axis alone is said of both.
 */
export function positionArea(value: string) {
  const words = splitWords(value.toLowerCase());
  const isNone = words.length === 1 && words[0] === NONE;
  if (isNone) {
    return NONE;
  }

  const [first, second, ...rest] = words.slice(0, MAX_WORDS + 1).map(readWord);
  const isReadable = first !== undefined && first !== null && second !== null && rest.length === 0;
  if (!isReadable) {
    return null;
  }

  const isAlone = second === undefined;
  if (isAlone) {
    const other = first.isVertical === null ? first.lines : ALL;
    return (first.isVertical === false ? [...other, ...first.lines] : [...first.lines, ...other]).join(" ");
  }

  const isTurned = first.isVertical === false || second.isVertical === true;
  const [rows, columns] = isTurned ? [second, first] : [first, second];
  const isOneAxis = rows.isVertical === false || columns.isVertical === true;
  return isOneAxis ? null : [...rows.lines, ...columns.lines].join(" ");
}
