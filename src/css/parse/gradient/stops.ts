import { clean, fail, isFailure, MAX_STOP_POSITIONS } from "./shared.ts";
import type { GradientStop } from "./shared.ts";
import type { SizedStop } from "./spec.ts";
import { parseColor } from "#src/css/parse/color/colors.js";
import { parseLength, parsePercent, splitWords } from "#src/css/parse/math/values.js";

const MIN_STOPS = 2;
const TRANSPARENT_ALPHA_PREFIX = "#00";
const ARGB_LENGTH = 9;
const RGB_DIGITS = 6;

function withoutOpacity(color: string) {
  return `${TRANSPARENT_ALPHA_PREFIX}${color.slice(-RGB_DIGITS)}`;
}

function isFullyTransparent(color: string) {
  return color.length === ARGB_LENGTH && color.startsWith(TRANSPARENT_ALPHA_PREFIX);
}

/** The positions one stop word names, or why it names none. */
type PositionsOf = (word: string) => Omit<SizedStop, "color">[] | ReturnType<typeof fail>;

// A stop of a linear or radial gradient: a percentage or px.
function linePosition(word: string) {
  const length = parseLength(word);
  const isPixels = length !== null && length !== 0;
  const position = length ?? parsePercent(word);
  const isPosition = position !== null;
  if (!isPosition) {
    return fail(`"${word}" is not a stop position (a percentage or a length in px)`);
  }

  const isInRange = position >= 0 && (isPixels || position <= 1);
  return isInRange ? [{
    position,
    isPixels
  }] : fail(`"${word}" is outside the gradient (a WinUI stop sits between 0% and 100%, or at 0px or more)`);
}

function stopPositions({ words, positionsOf }: {
  words: string[];
  positionsOf: PositionsOf;
}) {
  const positions: Omit<SizedStop, "color">[] = [];
  for (const word of words) {
    const read = positionsOf(word);
    if (isFailure(read)) {
      return read;
    }

    positions.push(...read);
  }

  return positions;
}

// `red`, `red 20%` or `red 20% 40%` (a stop that holds its color between two places).
function parseColorStop({ text, positionsOf }: {
  text: string;
  positionsOf: PositionsOf;
}) {
  const [colorWord = "", ...positionWords] = splitWords(text);
  const color = parseColor(colorWord);
  const isVariable = colorWord.toLowerCase().startsWith("var(");
  if (isVariable) {
    return fail(`${colorWord} cannot be a gradient stop (a Style holds one resource reference per declaration; write the color)`);
  }

  const isColorMissing = color === null;
  if (isColorMissing) {
    const isHint = parsePercent(colorWord) !== null || parseLength(colorWord) !== null;
    const reason = isHint
      ? `a color hint ("${text}") has no WinUI meaning (a gradient interpolates linearly between its stops)`
      : `expected a color stop (a color and up to two percentages), found "${text}"`;
    return fail(reason);
  }

  const hasTooManyPositions = positionWords.length > MAX_STOP_POSITIONS;
  if (hasTooManyPositions) {
    return fail(`expected a color stop (a color and up to two percentages), found "${text}"`);
  }

  const positions = stopPositions({
    words: positionWords,
    positionsOf
  });
  if (isFailure(positions)) {
    return positions;
  }

  const stops: SizedStop[] = positions.length === 0 ? [{
    color,
    position: null,
    isPixels: false
  }] : positions.map(position => ({
    color,
    ...position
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
  let highest = 0;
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
      return color;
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

/** The color stops placed along a gradient line of `length` px (which only px stops read). */
export function stopsAlong({ stops, length }: {
  stops: readonly SizedStop[];
  length: number;
}) {
  return fadeTransparent(
           placeStops(
                           stops.map(({ color, position, isPixels }) => ({
    color,
    position: isPixels && position !== null ? position / length : position
  }))
                         )
         );
}

/**
 * The color stops of a gradient: as written (`raw`), and placed along it
 * (`stops`), which a px position (`hasPixels`) leaves to the element's size.
 */
export function parseStops({ args, positionsOf = linePosition }: {
  args: string[];
  positionsOf?: PositionsOf;
}) {
  const isTooShort = args.length < MIN_STOPS;
  if (isTooShort) {
    return fail("a gradient needs at least two color stops");
  }

  const raw: SizedStop[] = [];
  for (const arg of args) {
    const parsed = parseColorStop({
      text: arg,
      positionsOf
    });
    if (isFailure(parsed)) {
      return parsed;
    }

    raw.push(...parsed.stops);
  }

  return {
    isValid: true,
    raw,
    hasPixels: raw.some(stop => stop.isPixels),
    stops: stopsAlong({
      stops: raw,
      length: 1
    })
  } as const;
}
