import { lengthsOf, minus, plus } from "./clip-length.ts";
import type { Place } from "./clip-length.ts";
import { positionOf } from "./position.ts";
import type { ShapeCommand } from "./shape-schema.ts";

// Where the pen of a `shape()` is, and where its commands say it goes.

/** How many lengths a pair of coordinates is. */
export const COORDINATES = 2;
/** The word before the place a command ends at. */
export const WORD_TO = "to";
/** The word before how far from its start a command ends. */
export const WORD_BY = "by";
/** The word before a curve's control points. */
export const WORD_WITH = "with";
/** The word before an arc's radii. */
export const WORD_OF = "of";

/** Where the pen is, where the figure began, and what `smooth` reflects. */
export interface Pen {
  readonly current: Place;
  readonly start: Place;
  /** What `smooth` reflects: the last control point of a cubic or a quadratic curve. */
  readonly cubic: Place | null;
  readonly quadratic: Place | null;
}

/** A command, and the pen after it. */
export interface Step {
  readonly command: ShapeCommand;
  readonly pen: Pen;
}

/** One place moved by another. */
export function sum({ first, second }: {
  first: Place;
  second: Place;
}) {
  return {
    x: plus({
      first: first.x,
      second: second.x
    }),
    y: plus({
      first: first.y,
      second: second.y
    })
  } satisfies Place;
}

/** The control point a smooth curve starts with: the last one, turned about the pen. */
export function reflected({ control, around }: {
  control: Place | null;
  around: Place;
}) {
  return control === null ? around : {
    x: minus({
      first: sum({
        first: around,
        second: around
      }).x,
      second: control.x
    }),
    y: minus({
      first: sum({
        first: around,
        second: around
      }).y,
      second: control.y
    })
  } satisfies Place;
}

/** Two lengths; null for anything else. */
export function pairOf(words: readonly string[]) {
  const lengths = lengthsOf(words);
  const [x, y] = lengths ?? [];
  const isPair = lengths?.length === COORDINATES && x !== undefined && y !== undefined;
  return isPair ? {
    x,
    y
  } satisfies Place : null;
}

/** The words after a keyword, up to the next of `stops`; null without the keyword. */
export function between({ words, after, stops }: {
  words: readonly string[];
  after: string;
  stops: readonly string[];
}) {
  const iAfter = words.findIndex(word => word.toLowerCase() === after);
  const isAbsent = iAfter === -1;
  if (isAbsent) {
    return null;
  }

  const rest = words.slice(iAfter + 1);
  const iStop = rest.findIndex(word => stops.includes(word.toLowerCase()));
  return iStop === -1 ? rest : rest.slice(0, iStop);
}

/** Where a command ends, and whether it said so from its start. */
export interface Target {
  readonly end: Place;
  readonly isRelative: boolean;
}

/** Where a command ends: `to <position>` or `by <x> <y>`; null when it says neither. */
export function targetOf({ words, pen }: {
  words: readonly string[];
  pen: Pen;
}) {
  const [direction = ""] = words;
  const isRelative = direction.toLowerCase() === WORD_BY;
  const isAbsolute = direction.toLowerCase() === WORD_TO;
  const isDirected = isRelative || isAbsolute;
  if (!isDirected) {
    return null;
  }

  const placeWords = between({
    words,
    after: isRelative ? WORD_BY : WORD_TO,
    stops: [WORD_WITH, WORD_OF]
  }) ?? [];
  const written = isRelative ? pairOf(placeWords) : positionOf(placeWords);
  const isUnreadable = written === null;
  if (isUnreadable) {
    return null;
  }

  return {
    end: isRelative ? sum({
      first: pen.current,
      second: written
    }) : written,
    isRelative
  } satisfies Target;
}

/** Nothing for a smooth curve to reflect. */
export const FREE = {
  cubic: null,
  quadratic: null
} as const;
