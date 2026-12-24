import { convertColor, hueIndex, Space } from "#src/css/parse/color/spaces/color-spaces.js";
import type { Color, Missing, Triple } from "#src/css/parse/color/spaces/color-spaces.js";

// CSS Color 4's interpolation: in the space asked for, premultiplied by alpha,
// the hue turned the way the method says, and a missing channel taken from the
// other color.

const FULL_TURN = 360;
const HALF_TURN = 180;

/** Which way round the hue goes. */
export const HueMethod = {
  SHORTER: "shorter",
  LONGER: "longer",
  INCREASING: "increasing",
  DECREASING: "decreasing"
} as const;

/** One of the ways in `HueMethod`. */
export type HueMethod = (typeof HueMethod)[keyof typeof HueMethod];

/** The space and hue method of `in oklch longer hue`. */
export interface ColorInterpolation {
  space: Space;
  method: HueMethod;
}

// What each channel of a space means: a missing channel stays missing in a space that has the same one.
const ChannelRole = {
  RED: "red",
  GREEN: "green",
  BLUE: "blue",
  LIGHTNESS: "lightness",
  COLORFULNESS: "colorfulness",
  HUE: "hue",
  AXIS_A: "a",
  AXIS_B: "b",
  WHITENESS: "whiteness",
  BLACKNESS: "blackness"
} as const;
type ChannelRole = (typeof ChannelRole)[keyof typeof ChannelRole];

const RECTANGULAR = [ChannelRole.LIGHTNESS, ChannelRole.AXIS_A, ChannelRole.AXIS_B] as const;
const POLAR = [ChannelRole.LIGHTNESS, ChannelRole.COLORFULNESS, ChannelRole.HUE] as const;
const ROLES = new Map<Space, readonly ChannelRole[]>([
  [Space.LAB, RECTANGULAR],
  [Space.OKLAB, RECTANGULAR],
  [Space.LCH, POLAR],
  [Space.OKLCH, POLAR],
  [Space.HSL, [ChannelRole.HUE, ChannelRole.COLORFULNESS, ChannelRole.LIGHTNESS]],
  [Space.HWB, [ChannelRole.HUE, ChannelRole.WHITENESS, ChannelRole.BLACKNESS]]
]);
const LIGHT_ROLES = [ChannelRole.RED, ChannelRole.GREEN, ChannelRole.BLUE] as const;

// The least colorfulness a hue is seen at, in each polar space's own units.
const GrayLimit = {
  OKLCH: 0.0001,
  LCH: 0.015,
  HSL: 0.00001
} as const;
const GRAYS = new Map<Space, (channels: Triple) => boolean>([
  [Space.OKLCH, ([, chroma]) => chroma < GrayLimit.OKLCH],
  [Space.LCH, ([, chroma]) => chroma < GrayLimit.LCH],
  [Space.HSL, ([, saturation]) => saturation < GrayLimit.HSL],
  [Space.HWB, ([, whiteness, blackness]) => whiteness + blackness > 1 - GrayLimit.HSL]
]);

const NOTHING_MISSING: Missing = [false, false, false];

function rolesOf(space: Space) {
  return ROLES.get(space) ?? LIGHT_ROLES;
}

function missingAfterConversion({ color, converted }: {
  color: Color;
  converted: Color;
}) {
  const lost = new Set(rolesOf(color.space).filter((_, iChannel) => color.missing?.[iChannel] === true));
  const isHuePowerless = GRAYS.get(converted.space)?.(converted.channels) ?? false;
  const [first = false, second = false, third = false] = rolesOf(converted.space).map(role => {
    const isPowerless = isHuePowerless && role === ChannelRole.HUE;
    return isPowerless || lost.has(role);
  });
  return [first, second, third] as const;
}

/** A color in the space it is interpolated in: the channels it lacks there are missing, a gray's hue among them. */
export function forInterpolation({ color, space }: {
  color: Color;
  space: Space;
}) {
  const isSame = color.space === space;
  if (isSame) {
    return color;
  }

  const converted = convertColor({
    color,
    space
  });
  return {
    ...converted,
    missing: missingAfterConversion({
      color,
      converted
    }),
    ...color.isAlphaMissing === true && {
       isAlphaMissing: true 
    }
  } satisfies Color;
}

// How far each hue is turned so the interpolation goes the way the method says.
const HUE_TURNS: Readonly<Record<HueMethod, (gap: number) => readonly [number, number]>> = {
  [HueMethod.SHORTER](gap) {
    const isFarForward = gap > HALF_TURN;
    const isFarBack = gap < -HALF_TURN;
    return [isFarForward ? FULL_TURN : 0, isFarBack ? FULL_TURN : 0];
  },
  [HueMethod.LONGER](gap) {
    const isNearForward = gap > 0 && gap < HALF_TURN;
    const isNearBack = gap <= 0 && gap > -HALF_TURN;
    return [isNearForward ? FULL_TURN : 0, isNearBack ? FULL_TURN : 0];
  },
  [HueMethod.INCREASING]: gap => [0, gap < 0 ? FULL_TURN : 0],
  [HueMethod.DECREASING]: gap => [gap > 0 ? FULL_TURN : 0, 0]
};

function mixHue({ first, second, method, progress }: {
  first: number;
  second: number;
  method: HueMethod;
  progress: number;
}) {
  const [fromTurn, toTurn] = HUE_TURNS[method](second - first);
  const from = first + fromTurn;
  const to = second + toTurn;
  return ((from + (to - from) * progress) % FULL_TURN + FULL_TURN) % FULL_TURN;
}

// The two values of a channel, a missing one taken from the other color.
function pairOf({ first, second, isFirstMissing, isSecondMissing }: {
  first: number;
  second: number;
  isFirstMissing: boolean;
  isSecondMissing: boolean;
}) {
  return [isFirstMissing ? second : first, isSecondMissing ? first : second] as const;
}

function alphasOf({ from, to }: {
  from: Color;
  to: Color;
}) {
  const isFromMissing = from.isAlphaMissing === true;
  const isToMissing = to.isAlphaMissing === true;
  const isMissing = isFromMissing && isToMissing;
  return {
    isMissing,
    pair: isMissing ? [1, 1] as const : pairOf({
      first: from.alpha,
      second: to.alpha,
      isFirstMissing: isFromMissing,
      isSecondMissing: isToMissing
    })
  };
}

/** The color a share of the way from one color to another; both must be `forInterpolation` of the space. */
export function interpolate({ from, to, method, progress }: {
  from: Color;
  to: Color;
  method: HueMethod;
  progress: number;
}) {
  const { space } = from;
  const iHue = hueIndex(space);
  const { pair: [fromAlpha, toAlpha], isMissing: isAlphaMissing } = alphasOf({
    from,
    to
  });
  const alpha = fromAlpha + (toAlpha - fromAlpha) * progress;
  const divisor = alpha === 0 ? 1 : alpha;
  const fromMissing = from.missing ?? NOTHING_MISSING;
  const toMissing = to.missing ?? NOTHING_MISSING;
  function channel(iChannel: 0 | 1 | 2) {
    const [first, second] = pairOf({
      first: from.channels[iChannel],
      second: to.channels[iChannel],
      isFirstMissing: fromMissing[iChannel],
      isSecondMissing: toMissing[iChannel]
    });
    const isHue = iChannel === iHue;
    return isHue ? mixHue({
      first,
      second,
      method,
      progress
    }) : (first * fromAlpha * (1 - progress) + second * toAlpha * progress) / divisor;
  }

  return {
    space,
    channels: [channel(0), channel(1), channel(2)],
    alpha: isAlphaMissing ? 0 : alpha,
    missing: [fromMissing[0] && toMissing[0], fromMissing[1] && toMissing[1], fromMissing[2] && toMissing[2]],
    ...isAlphaMissing && {
       isAlphaMissing: true 
    }
  } satisfies Color;
}

const INTERPOLATION_SPACES: ReadonlySet<string> = new Set([...Object.values(Space), "xyz-d65"]);
const HEAD = /^in\s+([a-z0-9-]+)(?:\s+(shorter|longer|increasing|decreasing)\s+hue)?$/iu;

function isSpace(name: string): name is Space {
  return INTERPOLATION_SPACES.has(name);
}

function isHueMethod(name: string): name is HueMethod {
  return Object.values<string>(HueMethod).includes(name);
}

/** The words `in <space> [<method> hue]`; null when they are not that, or a hue method is given to a space without a hue. */
export function parseInterpolation(text: string) {
  const match = HEAD.exec(text.trim());
  const written = (match?.[1] ?? "").toLowerCase();
  const name = written === "xyz-d65" ? Space.XYZ : written;
  const method = (match?.[2] ?? HueMethod.SHORTER).toLowerCase();
  const isKnown = isSpace(name) && isHueMethod(method);
  if (!isKnown) {
    return null;
  }

  const isMethodWritten = match?.[2] !== undefined;
  const isHueless = isMethodWritten && hueIndex(name) === null;
  return isHueless ? null : {
    space: name,
    method
  } satisfies ColorInterpolation;
}
