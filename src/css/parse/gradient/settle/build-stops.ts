import { parseColor } from "#src/css/parse/color/colors.js";
import { readColor } from "#src/css/parse/color/read-color.js";
import type { Color } from "#src/css/parse/color/spaces/color-spaces.js";
import { isFailure, MAX_STOP_POSITIONS } from "#src/css/parse/gradient/shared.js";
import { turnPosition } from "#src/css/parse/gradient/shapes/conic.js";
import { linePosition } from "#src/css/parse/gradient/stops.js";
import { FULL, minus, plus, ZERO } from "#src/css/parse/paint/clip/clip-length.js";
import type { Length } from "#src/css/parse/paint/clip/clip-length.js";
import { splitWords } from "#src/css/parse/syntax/split.js";

// The stops of a gradient as the build works with them: the colors unrounded,
// every place known, and the color hints on the stop they come after.

const RESOURCE = /^resource\(\w+\)$/u;

/** A stop with its color, or the WinUI resource that is one, and its place. */
export interface BuildStop {
  /** Null for a resource, whose color only the running app knows. */
  readonly color: Color | null;
  readonly text: string;
  readonly position: Length;
  /** The color hint between this stop and the next one. */
  readonly hint: Length | null;
}

interface RawStop {
  color: Color | null;
  text: string;
  position: Length | null;
  hint: Length | null;
}

/** The colors every browser read before CSS Color 4: between two of them a gradient goes through sRGB. */
export function isLegacyColor(text: string) {
  return parseColor(text) !== null || /^(?:rgba?|hsla?|hwb)\((?!\s*from\s)/iu.test(text) || RESOURCE.test(text);
}

/** Whether a word is a color a stop can have at build time. */
export function isStopColor(word: string) {
  return RESOURCE.test(word) || readColor(word) !== null;
}

// The places of one stop or hint, or null when a word is none.
function placesOf({ words, isConic }: {
  words: readonly string[];
  isConic: boolean;
}) {
  const places = words.map(isConic ? turnPosition : linePosition);
  const read = places.flatMap(place => (isFailure(place) ? [] : [place]));
  return read.length === words.length ? read : null;
}

// Gives the stop before it a hint; false where a hint has no place.
function takeHint({ stops, places }: {
  stops: readonly RawStop[];
  places: readonly Length[];
}) {
  const [hint] = places;
  const previous = stops.at(-1);
  const isMisplaced = hint === undefined || places.length !== 1 || previous === undefined || previous.hint !== null;
  if (isMisplaced) {
    return false;
  }

  previous.hint = hint;
  return true;
}

// Adds a color at each of its places, or at one still to be worked out.
function takeColor({ stops, places, text }: {
  stops: RawStop[];
  places: readonly Length[];
  text: string;
}) {
  const color = RESOURCE.test(text) ? null : readColor(text);
  const positions = places.length === 0 ? [null] : places;
  for (const position of positions) {
    stops.push({
      color,
      text,
      position,
      hint: null
    });
  }

  return true;
}

// The stops and hints as written; null when one is neither.
function rawStops({ args, isConic }: {
  args: readonly string[];
  isConic: boolean;
}) {
  const stops: RawStop[] = [];
  for (const arg of args) {
    const words = splitWords(arg);
    const [first = ""] = words;
    const isColor = isStopColor(first);
    const places = placesOf({
      words: isColor ? words.slice(1) : words,
      isConic
    });
    const isUnreadable = places === null || places.length > MAX_STOP_POSITIONS;
    if (isUnreadable) {
      return null;
    }

    const isTaken = isColor ? takeColor({
      stops,
      places,
      text: first
    }) : takeHint({
      stops,
      places
    });
    if (!isTaken) {
      return null;
    }
  }

  const isEndingInHint = stops.at(-1)?.hint !== null;
  return isEndingInHint ? null : stops;
}

/** Whether two places are in one unit, so that what is between them can be told apart before the size is known. */
export function areAligned(places: readonly Length[]) {
  return places.every(({ pixels }) => pixels === 0) || places.every(({ percent }) => percent === 0);
}

/** The place a share of the way from one to another. */
export function placeBetween({ from, to, share }: {
  from: Length;
  to: Length;
  share: number;
}) {
  return plus({
    first: from,
    second: minus({
      first: to,
      second: from
    }),
    scale: share
  });
}

// Where the places are in one unit, none sits before the one ahead of it.
function inOrder(positions: readonly (Length | null)[]) {
  const isOrdered = areAligned(positions.filter(position => position !== null));
  if (!isOrdered) {
    return [...positions];
  }

  let highest: Length | null = null;
  return positions.map(position => {
    const isBehind = position !== null && highest !== null && position.percent + position.pixels < highest.percent + highest.pixels;
    highest = isBehind ? highest : position ?? highest;
    return isBehind ? highest : position;
  });
}

// CSS's fix-up: the ends default to 0% and 100%, and stops without a place share the gap evenly.
function placed(stops: readonly RawStop[]) {
  const last = stops.length - 1;
  const positions = inOrder(stops.map(({ position }, i) => position ?? (i === 0 ? ZERO : null) ?? (i === last ? FULL : null)));
  let iPlaced = 0;
  for (const [i, position] of positions.entries()) {
    const isGapEnd = position !== null && i > iPlaced;
    if (!isGapEnd) {
      continue;
    }

    for (let iBetween = iPlaced + 1; iBetween < i; iBetween++) {
      positions[iBetween] = placeBetween({
        from: positions[iPlaced] ?? ZERO,
        to: position,
        share: (iBetween - iPlaced) / (i - iPlaced)
      });
    }

    iPlaced = i;
  }

  return stops.map(({ color, text, hint }, i) => ({
    color,
    text,
    hint,
    position: positions[i] ?? ZERO
  } satisfies BuildStop));
}

/** The stops of a gradient's arguments, each in its place; null when one of them is no stop. */
export function buildStops(input: {
  args: readonly string[];
  isConic: boolean;
}) {
  const stops = rawStops(input);
  return stops === null ? null : placed(stops);
}
