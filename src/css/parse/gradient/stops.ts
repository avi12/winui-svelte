import { clean, fail, isFailure, MAX_STOP_POSITIONS, SHOWN_RESOURCE } from "./shared.ts";
import type { GradientStop } from "./shared.ts";
import type { SizedStop } from "./spec.ts";
import { parseColor } from "#src/css/parse/color/colors.js";
import { FULL, lengthOf, lengthPixels, ZERO } from "#src/css/parse/paint/clip/clip-length.js";
import type { Length } from "#src/css/parse/paint/clip/clip-length.js";
import { splitWords } from "#src/css/parse/syntax/split.js";

const RESOURCE = /^resource\((\w+)\)$/u;
const TRANSPARENT_ALPHA_PREFIX = "#00";
const ARGB_LENGTH = 9;
const RGB_DIGITS = 6;

function withoutOpacity(color: string) {
  return `${TRANSPARENT_ALPHA_PREFIX}${color.slice(-RGB_DIGITS)}`;
}

function isFullyTransparent(color: string) {
  return color.length === ARGB_LENGTH && color.startsWith(TRANSPARENT_ALPHA_PREFIX);
}

/** The place one stop word names, or why it names none. */
type PositionOf = (word: string) => Length | ReturnType<typeof fail>;

/** The place of a stop of a linear or radial gradient: a percentage, px or a calc() of both. */
export function linePosition(word: string) {
  return lengthOf(word) ?? fail(`"${word}" is not a stop position (a percentage, a length in px or a calc() of the two)`);
}

function stopPositions({ words, positionOf }: {
  words: string[];
  positionOf: PositionOf;
}) {
  const positions: Length[] = [];
  for (const word of words) {
    const read = positionOf(word);
    if (isFailure(read)) {
      return read;
    }

    positions.push(read);
  }

  return positions;
}

// A color, or a Color resource by its key (`resource(TextFillColorPrimary)`, which the build writes for a `var()`).
function stopColor(word: string) {
  const key = RESOURCE.exec(word)?.[1];
  return key === undefined ? parseColor(word) : `${SHOWN_RESOURCE}${key}}`;
}

// `red`, `red 20%` or `red 20% 40%` (a stop that holds its color between two places).
function parseColorStop({ text, positionOf }: {
  text: string;
  positionOf: PositionOf;
}) {
  const [colorWord = "", ...positionWords] = splitWords(text);
  const color = stopColor(colorWord);
  const isVariable = colorWord.toLowerCase().startsWith("var(");
  if (isVariable) {
    return fail(`${colorWord} cannot be a stop here (the build writes a custom property into the gradient of a <style>; in a style attribute write the color)`);
  }

  const isColorMissing = color === null;
  if (isColorMissing) {
    const isHint = !isFailure(positionOf(colorWord));
    const reason = isHint
      ? `the color hint "${text}" is worked out by the build, which needs colors it knows and places in one unit: write them so, in a <style>`
      : `expected a color stop (a color and up to two places), found "${text}"`;
    return fail(reason);
  }

  const hasTooManyPositions = positionWords.length > MAX_STOP_POSITIONS;
  if (hasTooManyPositions) {
    return fail(`expected a color stop (a color and up to two places), found "${text}"`);
  }

  const positions = stopPositions({
    words: positionWords,
    positionOf
  });
  if (isFailure(positions)) {
    return positions;
  }

  const stops: SizedStop[] = positions.length === 0 ? [{
    color,
    position: null
  }] : positions.map(position => ({
    color,
    position
  }));
  return {
    isValid: true,
    stops
  } as const;
}

// CSS's color stop fix-up: the ends default to 0% and 100%, a stop never sits
// before the one ahead of it, and stops without a place share the gap evenly.
function placeStops(raw: {
  color: string;
  position: number | null;
}[]) {
  const positions = raw.map(stop => stop.position);
  const lastIndex = positions.length - 1;
  positions[0] ??= 0;
  positions[lastIndex] ??= 1;
  let highest = Number.NEGATIVE_INFINITY;
  for (const [index, position] of positions.entries()) {
    const isPlaced = position !== null;
    if (isPlaced) {
      highest = Math.max(highest, position);
      positions[index] = highest;
    }
  }

  let previousPlaced = 0;
  for (let index = 1; index <= lastIndex; index++) {
    const isPlaced = positions[index] !== null;
    if (isPlaced) {
      const from = positions[previousPlaced] ?? 0;
      const to = positions[index] ?? 0;
      const gaps = index - previousPlaced;
      for (let between = previousPlaced + 1; between < index; between++) {
        positions[between] = from + ((to - from) * (between - previousPlaced)) / gaps;
      }

      previousPlaced = index;
    }
  }

  return raw.map((stop, index) => ({
    color: stop.color,
    offset: clean(positions[index] ?? 0)
  }));
}

function nearestVisible({ stops, from, step }: {
  stops: GradientStop[];
  from: number;
  step: 1 | -1;
}) {
  for (let index = from + step; index >= 0 && index < stops.length; index += step) {
    const color = stops[index]?.color;
    const isVisible = color !== undefined && !isFullyTransparent(color);
    if (isVisible) {
      // The color of a resource is known to the running app alone
      return color.startsWith(SHOWN_RESOURCE) ? null : color;
    }
  }

  return null;
}

// CSS fades toward `transparent` with the color of its neighbors (it
// interpolates premultiplied), where a plain #00FFFFFF would tint the fade
// white. A transparent stop becomes each neighbor's color at no opacity.
function fadeTransparent(stops: GradientStop[]) {
  return stops.flatMap((stop, index) => {
    if (!isFullyTransparent(stop.color)) {
      return [stop];
    }

    const neighbors = [
      nearestVisible({
        stops,
        from: index,
        step: -1
      }),
      nearestVisible({
        stops,
        from: index,
        step: 1
      })
    ].filter(color => color !== null).map(withoutOpacity);
    const faded = [...new Set(neighbors)];
    return faded.length === 0 ? [stop] : faded.map(color => ({
      color,
      offset: stop.offset
    }));
  });
}

/** The color stops placed along a gradient line of `length` px. */
export function stopsAlong({ stops, length }: {
  stops: readonly SizedStop[];
  length: number;
}) {
  return fadeTransparent(
           placeStops(
                           stops.map(({ color, position }) => ({
    color,
    position: position === null ? null : lengthPixels({
      length: position,
      reference: length
    }) / length
  }))
                         )
         );
}

/**
 * The color stops of a gradient: as written (`raw`), and placed along it
 * (`stops`), which a px position (`hasPixels`) leaves to the element's size.
 * One stop alone is its color all over.
 */
export function parseStops({ args, positionOf = linePosition }: {
  args: string[];
  positionOf?: PositionOf;
}) {
  const raw: SizedStop[] = [];
  for (const arg of args) {
    const parsed = parseColorStop({
      text: arg,
      positionOf
    });
    if (isFailure(parsed)) {
      return parsed;
    }

    raw.push(...parsed.stops);
  }

  const [only] = raw;
  const isEmpty = only === undefined;
  if (isEmpty) {
    return fail("a gradient needs a color stop");
  }

  const isSingle = raw.length === 1;
  const stops = isSingle ? [ZERO, FULL].map(position => ({
    ...only,
    position
  })) : raw;
  return {
    isValid: true,
    raw: stops,
    hasPixels: stops.some(({ position }) => position !== null && position.pixels !== 0),
    stops: stopsAlong({
      stops,
      length: 1
    })
  } as const;
}
