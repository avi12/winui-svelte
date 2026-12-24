import { convertColor, Space } from "./color-spaces.ts";
import type { Color, Triple } from "./color-spaces.ts";
import { mapTriple } from "./matrices.ts";

// CSS Color 4's gamut mapping: a color sRGB cannot show keeps its lightness and
// hue and loses chroma, until clipping it makes no difference anyone can see.

const JUST_NOTICEABLE = 0.02;
const EPSILON = 0.0001;
// How far a channel may stray from 0 to 1 by rounding alone.
const ROUNDING = 0.0001;

function isShown(channels: Triple) {
  return channels.every(channel => channel >= -ROUNDING && channel <= 1 + ROUNDING);
}

function clipped(channels: Triple) {
  return mapTriple({
    triple: channels,
    map: channel => Math.min(1, Math.max(0, channel))
  });
}

function srgbOf(color: Color) {
  return convertColor({
    color,
    space: Space.SRGB
  }).channels;
}

// How different two colors look: their distance in OKLab.
function difference({ channels, other }: {
  channels: Triple;
  other: Color;
}) {
  const first = convertColor({
    color: {
      space: Space.SRGB,
      channels,
      alpha: 1
    },
    space: Space.OKLAB
  }).channels;
  const second = convertColor({
    color: other,
    space: Space.OKLAB
  }).channels;
  return Math.hypot(first[0] - second[0], first[1] - second[1], first[2] - second[2]);
}

// The most chroma a lightness and hue can have before clipping is noticed.
function withoutExcessChroma({ lightness, chroma, hue }: {
  lightness: number;
  chroma: number;
  hue: number;
}) {
  function withChroma(amount: number) {
    return {
      space: Space.OKLAB,
      channels: convertColor({
        color: {
          space: Space.OKLCH,
          channels: [lightness, amount, hue],
          alpha: 1
        },
        space: Space.OKLAB
      }).channels,
      alpha: 1
    } satisfies Color;
  }

  let least = 0;
  let most = chroma;
  let result = clipped(srgbOf(withChroma(chroma)));
  let isResultClose = difference({
    channels: result,
    other: withChroma(chroma)
  }) < JUST_NOTICEABLE;
  if (isResultClose) {
    return result;
  }

  while (most - least > EPSILON) {
    const middle = (least + most) / 2;
    const candidate = withChroma(middle);
    const channels = srgbOf(candidate);
    result = clipped(channels);
    isResultClose = isShown(channels) || difference({
      channels: result,
      other: candidate
    }) < JUST_NOTICEABLE;

    if (isResultClose) {
      least = middle;
    } else {
      most = middle;
    }
  }

  return result;
}

/** A color's sRGB channels from 0 to 1, mapped into what sRGB can show as CSS Color 4 says. */
export function shownInSrgb(color: Color) {
  const channels = srgbOf(color);
  if (isShown(channels)) {
    return clipped(channels);
  }

  const [lightness, chroma, hue] = convertColor({
    color,
    space: Space.OKLCH
  }).channels;
  const isWhite = lightness >= 1;
  const isBlack = lightness <= 0;
  if (isWhite || isBlack) {
    const end = Number(isWhite);
    return [end, end, end] as const;
  }

  return withoutExcessChroma({
    lightness,
    chroma,
    hue
  });
}
