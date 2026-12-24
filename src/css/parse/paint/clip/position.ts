import { FULL, lengthOf, minus, shareOf } from "./clip-length.ts";
import type { Length, Place } from "./clip-length.ts";

// `<position>`: where a circle's center, a shape's point or a mask's image is.

const HALF = 0.5;
const ONE_WORD = 1;
const TWO_WORDS = 2;
const FOUR_WORDS = 4;

const Axis = {
  HORIZONTAL: "horizontal",
  VERTICAL: "vertical"
} as const;

type Axis = (typeof Axis)[keyof typeof Axis];

interface Side {
  readonly axis: Axis | null;
  readonly fraction: number;
}

const SIDES = new Map<string, Side>([
  ["left", {
    axis: Axis.HORIZONTAL,
    fraction: 0
  }],
  ["x-start", {
    axis: Axis.HORIZONTAL,
    fraction: 0
  }],
  ["right", {
    axis: Axis.HORIZONTAL,
    fraction: 1
  }],
  ["x-end", {
    axis: Axis.HORIZONTAL,
    fraction: 1
  }],
  ["top", {
    axis: Axis.VERTICAL,
    fraction: 0
  }],
  ["y-start", {
    axis: Axis.VERTICAL,
    fraction: 0
  }],
  ["bottom", {
    axis: Axis.VERTICAL,
    fraction: 1
  }],
  ["y-end", {
    axis: Axis.VERTICAL,
    fraction: 1
  }],
  ["center", {
    axis: null,
    fraction: HALF
  }]
]);

/** The middle of the box. */
export const CENTER: Place = {
  x: shareOf(HALF),
  y: shareOf(HALF)
};

interface Coordinate {
  readonly axis: Axis | null;
  readonly length: Length;
}

function coordinateOf(word: string) {
  const side = SIDES.get(word.toLowerCase());
  const isSide = side !== undefined;
  if (isSide) {
    return {
      axis: side.axis,
      length: shareOf(side.fraction)
    } satisfies Coordinate;
  }

  const length = lengthOf(word);
  return length === null ? null : {
    axis: null,
    length
  } satisfies Coordinate;
}

// `right 10px`: a distance from a side, inwards.
function fromSide([sideWord = "", offsetWord = ""]: readonly string[]) {
  const side = SIDES.get(sideWord.toLowerCase());
  const offset = lengthOf(offsetWord);
  const isUnreadable = side === undefined || side.axis === null || offset === null;
  if (isUnreadable) {
    return null;
  }

  const isNearSide = side.fraction === 0;
  return {
    axis: side.axis,
    length: isNearSide ? offset : minus({
      first: FULL,
      second: offset
    })
  } satisfies Coordinate;
}

function placeOf({ first, second }: {
  first: Coordinate | null;
  second: Coordinate | null;
}) {
  const isUnreadable = first === null || second === null;
  if (isUnreadable) {
    return null;
  }

  const isSwapped = first.axis === Axis.VERTICAL || second.axis === Axis.HORIZONTAL;
  const [across, down] = isSwapped ? [second, first] : [first, second];
  const isContradictory = across.axis === Axis.VERTICAL || down.axis === Axis.HORIZONTAL;
  return isContradictory ? null : {
    x: across.length,
    y: down.length
  } satisfies Place;
}

/** One coordinate of `hline to` or `vline to`: a length, or a side of that axis or the center. */
export function coordinateAlong({ word, isHorizontal }: {
  word: string;
  isHorizontal: boolean;
}) {
  const coordinate = coordinateOf(word);
  const axis = coordinate?.axis ?? null;
  const isOfAxis = axis === null || (axis === Axis.HORIZONTAL) === isHorizontal;
  return coordinate !== null && isOfAxis ? coordinate.length : null;
}

/**
 * A `<position>` of one word (the other axis is centered), two, or two sides
 * each with its distance (`right 10px bottom 20px`); null for anything else.
 */
export function positionOf(words: readonly string[]) {
  const isFull = words.length === FOUR_WORDS;
  if (isFull) {
    return placeOf({
      first: fromSide(words.slice(0, TWO_WORDS)),
      second: fromSide(words.slice(TWO_WORDS))
    });
  }

  const isShort = words.length === ONE_WORD || words.length === TWO_WORDS;
  const [first = "", second = "center"] = words;
  return isShort ? placeOf({
    first: coordinateOf(first),
    second: coordinateOf(second)
  }) : null;
}
