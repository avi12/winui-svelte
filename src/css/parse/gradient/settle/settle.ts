import { replaceCalls } from "#src/css/parse/syntax/calls.js";
import { spellCss } from "#src/css/parse/color/functions/color-functions.js";
import { HueMethod, parseInterpolation } from "#src/css/parse/color/functions/interpolate.js";
import type { ColorInterpolation } from "#src/css/parse/color/functions/interpolate.js";
import { Space } from "#src/css/parse/color/spaces/color-spaces.js";
import type { Color } from "#src/css/parse/color/spaces/color-spaces.js";
import type { Length } from "#src/css/parse/paint/clip/clip-length.js";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";
import { areAligned, buildStops, isLegacyColor, isStopColor, placeBetween } from "./build-stops.ts";
import type { BuildStop } from "./build-stops.ts";
import { sampleColors } from "./sample-colors.ts";

// A gradient the way WinUI draws one: straight lines through sRGB from stop to
// stop, not weighed by opacity. What CSS has beyond that (`in oklch longer hue`,
// a color hint, a fade between two opacities) becomes more stops, once, in the
// build, so a window reads plain gradients only.

const GRADIENT_CALL = /(?<![\w-])(?:repeating-)?(?:linear|radial|conic)-gradient\(/giu;
const IN_SPACE = "in";
const HUE = "hue";
const METHOD_WORDS = 4;
const SPACE_WORDS = 2;
const PLACE_DIGITS = 3;
const HALF = 0.5;

interface GradientParts {
  /** The direction, shape, size and position, without the color space. */
  readonly config: string;
  /** Null when none is written. */
  readonly interpolation: ColorInterpolation | null;
  readonly args: readonly string[];
}

// The first argument holds a direction or a shape, a color space, or both, in either order; null for a space CSS does not name.
function partsOf(args: readonly string[]) {
  const [first = "", ...rest] = args;
  const words = splitWords(first);
  const isStop = isStopColor(words[0] ?? "");
  if (isStop) {
    return {
      config: "",
      interpolation: null,
      args
    } satisfies GradientParts;
  }

  const iIn = words.findIndex(word => word.toLowerCase() === IN_SPACE);
  const hasNoSpace = iIn === -1;
  if (hasNoSpace) {
    return {
      config: first,
      interpolation: null,
      args: rest
    } satisfies GradientParts;
  }

  const isMethodWritten = words[iIn + METHOD_WORDS - 1]?.toLowerCase() === HUE;
  const length = isMethodWritten ? METHOD_WORDS : SPACE_WORDS;
  const interpolation = parseInterpolation(words.slice(iIn, iIn + length).join(" "));
  return interpolation === null ? null : {
    config: words.toSpliced(iIn, length).join(" "),
    interpolation,
    args: rest
  } satisfies GradientParts;
}

// CSS goes through OKLab where a color is written with one of the newer functions, else through sRGB.
function defaultInterpolation(stops: readonly BuildStop[]) {
  return {
    space: stops.every(({ text }) => isLegacyColor(text)) ? Space.SRGB : Space.OKLAB,
    method: HueMethod.SHORTER
  } satisfies ColorInterpolation;
}

function placeText({ percent, pixels }: Length) {
  const [share, length] = [percent, pixels].map(value => Number(value.toFixed(PLACE_DIGITS)));
  const isLength = share === 0 && length !== 0;
  if (isLength) {
    return `${length}px`;
  }

  const isLess = Math.sign(pixels) === -1;
  return length === 0 ? `${share}%` : `calc(${share}% ${isLess ? "-" : "+"} ${Math.abs(length ?? 0)}px)`;
}

function stopText({ color, position }: {
  color: Color | string;
  position: Length;
}) {
  return `${typeof color === "string" ? color : spellCss(color)} ${placeText(position)}`;
}

// How far along the span the hint is, a half where there is none; null where the units keep it from being told.
function middleOf({ stop, next }: {
  stop: BuildStop;
  next: BuildStop;
}) {
  const isUnhinted = stop.hint === null;
  if (isUnhinted) {
    return HALF;
  }

  const places = [stop.position, stop.hint, next.position];
  if (!areAligned(places)) {
    return null;
  }

  const [start = 0, middle = 0, end = 0] = places.map(({ percent, pixels }) => percent + pixels);
  return end > start ? (middle - start) / (end - start) : HALF;
}

// The stops from one stop to the next, both included; null for one that cannot be worked out.
function spanStops({ stop, next, interpolation }: {
  stop: BuildStop;
  next: BuildStop;
  interpolation: ColorInterpolation;
}) {
  const middle = middleOf({
    stop,
    next
  });
  const isKnown = stop.color !== null && next.color !== null;
  const isPlain = interpolation.space === Space.SRGB && middle === HALF;
  const isUnworkable = middle === null || (!isKnown && !isPlain);
  if (isUnworkable) {
    return null;
  }

  if (!isKnown) {
    return [stop, next].map(({ color, text, position }) => stopText({
      color: color ?? text,
      position
    }));
  }

  return sampleColors({
    from: stop.color,
    to: next.color,
    interpolation,
    middle
  }).map(({ share, color }) => stopText({
    color,
    position: placeBetween({
      from: stop.position,
      to: next.position,
      share
    })
  }));
}

function settledStops({ stops, interpolation }: {
  stops: readonly BuildStop[];
  interpolation: ColorInterpolation;
}) {
  const texts: string[] = [];
  for (const [i, stop] of stops.entries()) {
    const next = stops[i + 1];
    const isLast = next === undefined;
    if (isLast) {
      break;
    }

    const span = spanStops({
      stop,
      next,
      interpolation
    });
    const isUnworkable = span === null;
    if (isUnworkable) {
      return null;
    }

    texts.push(...span.filter((text, iText) => iText > 0 || text !== texts.at(-1)));
  }

  return texts;
}

// Whether WinUI's straight lines draw the gradient as it is written.
function isPlainAlready({ parts, stops, interpolation }: {
  parts: GradientParts;
  stops: readonly BuildStop[];
  interpolation: ColorInterpolation;
}) {
  const isAsWritten = parts.interpolation === null && interpolation.space === Space.SRGB && stops.every(({ hint }) => hint === null);
  const isEvenlyClear = stops.every(({ color }, i) => {
    const alpha = color?.alpha ?? 1;
    const nextAlpha = stops[i + 1]?.color?.alpha ?? alpha;
    return alpha === nextAlpha || alpha === 0 || nextAlpha === 0;
  });
  return isAsWritten && isEvenlyClear;
}

function settledCall(call: string) {
  const open = call.indexOf("(");
  const parts = partsOf(splitCommas(call.slice(open + 1, -1)));
  const stops = parts === null ? null : buildStops({
    args: parts.args,
    isConic: call.slice(0, open).toLowerCase().includes("conic")
  });
  const isUnreadable = parts === null || stops === null || stops.length === 0;
  if (isUnreadable) {
    return null;
  }

  const interpolation = parts.interpolation ?? defaultInterpolation(stops);
  const isKept = isPlainAlready({
    parts,
    stops,
    interpolation
  });
  if (isKept) {
    return null;
  }

  const [only] = stops;
  const isSingle = stops.length === 1 && only !== undefined;
  const texts = isSingle ? [stopText({
    color: only.color ?? only.text,
    position: only.position
  })] : settledStops({
    stops,
    interpolation
  });
  return texts === null ? null : `${call.slice(0, open)}(${[...parts.config === "" ? [] : [parts.config], ...texts].join(", ")})`;
}

const OPEN_COLOR = /(?<![\w-])(?:var|light-dark)\(|(?<![\w-])currentcolor(?![\w-])/iu;

/**
 * A value with every gradient in it written as WinUI draws one. A gradient
 * whose colors are not all known yet (a `var()` in it) stays as it is, until
 * they are written in; `rest` works out the colors of everything else, of a
 * gradient that is plain already and of one that cannot be read among them.
 */
export function settleGradients({ value, rest }: {
  value: string;
  rest(text: string): string;
}) {
  return replaceCalls({
    value,
    pattern: GRADIENT_CALL,
    rest,
    replace: call => OPEN_COLOR.test(call) ? null : settledCall(call) ?? rest(call)
  });
}
