import { forInterpolation, interpolate } from "#src/css/parse/color/functions/interpolate.js";
import type { ColorInterpolation } from "#src/css/parse/color/functions/interpolate.js";
import type { Color } from "#src/css/parse/color/spaces/color-spaces.js";
import { shownInSrgb } from "#src/css/parse/color/spaces/gamut.js";

// WinUI goes from one stop to the next in a straight line through sRGB. A
// gradient through any other space is a curve there: stops are added along it
// until the straight pieces cannot be told from the curve.

const MAX_CHANNEL = 255;
// The largest difference of a channel, out of 255, between the curve and a piece.
const TOLERANCE = 1.5;
const MOST_HALVINGS = 6;
// Where a piece is compared with the curve
const PROBES = [1 / 4, 1 / 2, 3 / 4];
// Next to a color with no opacity, whose own channels say nothing
const NEARLY = 0.0001;
const HALF = 0.5;

/** A color on the way from one stop to the next. */
interface ColorSample {
  /** How far it is, from 0 to 1. */
  readonly share: number;
  readonly color: Color;
}

/** What is between two stops: their colors, the space between, and where the colors are half and half. */
interface ColorSpan {
  readonly from: Color;
  readonly to: Color;
  readonly interpolation: ColorInterpolation;
  /** The place of a color hint, from 0 to 1; a half where there is none. */
  readonly middle: number;
}

// CSS Images: a hint bends the progress so that it is a half there.
function progressAt({ share, middle }: {
  share: number;
  middle: number;
}) {
  const isEven = middle === HALF;
  if (isEven) {
    return share;
  }

  const isAtStart = middle <= 0;
  const isAtEnd = middle >= 1;
  if (isAtStart || isAtEnd) {
    return Number(isAtStart ? share > 0 : share >= 1);
  }

  return share ** (Math.log(HALF) / Math.log(middle));
}

function shownChannels(color: Color) {
  return shownInSrgb(color).map(channel => channel * MAX_CHANNEL);
}

/** The colors from one stop to the next, the first and the last included, close enough for straight lines between them. */
export function sampleColors({ from, to, interpolation, middle }: ColorSpan) {
  const { space, method } = interpolation;
  const start = forInterpolation({
    color: from,
    space
  });
  const end = forInterpolation({
    color: to,
    space
  });
  function mixAt(progress: number) {
    return interpolate({
      from: start,
      to: end,
      method,
      progress
    });
  }

  function colorAt(share: number) {
    const progress = progressAt({
      share,
      middle
    });
    const color = mixAt(progress);
    const isClear = color.alpha === 0;
    return isClear ? {
      ...mixAt(progress === 0 ? NEARLY : progress - NEARLY),
      alpha: 0
    } : color;
  }

  function sampleAt(share: number) {
    return {
      share,
      color: colorAt(share)
    } satisfies ColorSample;
  }

  // Whether the straight piece is as good as the curve, judged on what is seen: the channels with their opacity.
  function isStraight({ first, last }: {
    first: ColorSample;
    last: ColorSample;
  }) {
    const ends = [first, last].map(({ color }) => ({
      channels: shownChannels(color),
      alpha: color.alpha
    }));
    const [begin, finish] = ends;
    return PROBES.every(probe => {
      const { color } = sampleAt(first.share + (last.share - first.share) * probe);
      const alpha = (begin?.alpha ?? 0) + ((finish?.alpha ?? 0) - (begin?.alpha ?? 0)) * probe;
      const isAlphaClose = Math.abs(alpha - color.alpha) * MAX_CHANNEL <= TOLERANCE;
      return isAlphaClose && shownChannels(color).every((channel, i) => {
        const one = begin?.channels[i] ?? 0;
        const other = finish?.channels[i] ?? 0;
        return Math.abs((one + (other - one) * probe) * alpha - channel * color.alpha) <= TOLERANCE;
      });
    });
  }

  function between({ first, last, halvings }: {
    first: ColorSample;
    last: ColorSample;
    halvings: number;
  }) {
    const isDone = halvings === 0 || isStraight({
      first,
      last
    });
    if (isDone) {
      return [];
    }

    const center = sampleAt((first.share + last.share) / 2);
    const samples: ColorSample[] = [
      ...between({
        first,
        last: center,
        halvings: halvings - 1
      }),
      center,
      ...between({
        first: center,
        last,
        halvings: halvings - 1
      })
    ];
    return samples;
  }

  const first = sampleAt(0);
  const last = sampleAt(1);
  return [first, ...between({
    first,
    last,
    halvings: MOST_HALVINGS
  }), last];
}
