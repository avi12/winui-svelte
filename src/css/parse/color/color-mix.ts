import { convertColor, hueIndex, Space } from "./color-spaces.ts";
import { FULL_TURN, HALF, HALF_TURN } from "./color-functions.ts";
import type { Resolver } from "./modern-colors.ts";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";
import { parsePercent } from "#src/css/parse/math/values.js";
import type { Color } from "./color-spaces.ts";

const MIX_SPACES = new Map<string, Space>([
  ["srgb", Space.SRGB],
  ["srgb-linear", Space.SRGB_LINEAR],
  ["xyz", Space.XYZ],
  ["xyz-d65", Space.XYZ],
  ["xyz-d50", Space.XYZ_D50],
  ["lab", Space.LAB],
  ["lch", Space.LCH],
  ["oklab", Space.OKLAB],
  ["oklch", Space.OKLCH],
  ["hsl", Space.HSL],
  ["hwb", Space.HWB]
]);

const MIX_HEAD = /^in\s+([a-z0-9-]+)(?:\s+(shorter|longer|increasing|decreasing)\s+hue)?$/iu;

// How far each hue is turned (in degrees) so the interpolation goes the way the method says.
const HUE_ADJUSTMENTS = new Map<string, (gap: number) => readonly [number, number]>([
  ["shorter", gap => {
    const isFarForward = gap > HALF_TURN;
    const isFarBack = gap < -HALF_TURN;
    return [isFarForward ? FULL_TURN : 0, isFarBack ? FULL_TURN : 0];
  }],
  ["longer", gap => {
    const isNearForward = gap > 0 && gap < HALF_TURN;
    const isNearBack = gap <= 0 && gap > -HALF_TURN;
    return [isNearForward ? FULL_TURN : 0, isNearBack ? FULL_TURN : 0];
  }],
  ["increasing", gap => [0, gap < 0 ? FULL_TURN : 0]],
  ["decreasing", gap => [gap > 0 ? FULL_TURN : 0, 0]]
]);

// Interpolates two hues (degrees) by the method; the result is in 0 to 360.
function mixHue({ first, second, method, weight }: {
  first: number;
  second: number;
  method: string;
  weight: number;
}) {
  const [fromTurn, toTurn] = HUE_ADJUSTMENTS.get(method)?.(second - first) ?? [0, 0];
  const from = first + fromTurn;
  const to = second + toTurn;
  return ((from * (1 - weight) + to * weight) % FULL_TURN + FULL_TURN) % FULL_TURN;
}

// One color of a color-mix and its percentage, if it has one.
function mixPart({ text, resolver }: {
  text: string;
  resolver: Resolver;
}) {
  const words = splitWords(text);
  const percent = parsePercent(words.at(-1) ?? "");
  const color = resolver.color((percent === null ? words : words.slice(0, -1)).join(" "));
  return color === null ? null : {
    color,
    weight: percent
  };
}

/** Resolves a color-mix() call. */
export function mixed({ body, resolver }: {
  body: string;
  resolver: Resolver;
}) {
  const [head = "", firstText = "", secondText = "", ...rest] = splitCommas(body);
  const header = MIX_HEAD.exec(head.trim());
  const space = MIX_SPACES.get((header?.[1] ?? "").toLowerCase());
  const first = mixPart({
    text: firstText,
    resolver
  });
  const second = mixPart({
    text: secondText,
    resolver
  });
  const isMixable = space !== undefined && rest.length === 0 && first !== null && second !== null;
  if (!isMixable) {
    return null;
  }

  const firstWeight = first.weight ?? (second.weight === null ? HALF : 1 - second.weight);
  const secondWeight = second.weight ?? 1 - firstWeight;
  const total = firstWeight + secondWeight;
  const isEmpty = total <= 0;
  if (isEmpty) {
    return null;
  }

  return interpolate({
    colors: [
      convertColor({
        color: first.color,
        space
      }),
      convertColor({
        color: second.color,
        space
      })
    ],
    weights: [firstWeight / total, secondWeight / total],
    method: (header?.[2] ?? "shorter").toLowerCase(),
    opacity: Math.min(1, total)
  });
}

// Premultiplied-alpha interpolation of two colors in the same space.
function interpolate({ colors, weights, method, opacity }: {
  colors: readonly [Color, Color];
  weights: readonly [number, number];
  method: string;
  opacity: number;
}) {
  const [first, second] = colors;
  const [firstWeight, secondWeight] = weights;
  const { space } = first;
  const alpha = first.alpha * firstWeight + second.alpha * secondWeight;
  const hue = hueIndex(space);
  const divisor = alpha === 0 ? 1 : alpha;
  const channels = first.channels.map((channel, index) => {
    const other = second.channels[index] ?? 0;
    const isHue = index === hue;
    if (isHue) {
      return mixHue({
        first: channel,
        second: other,
        method,
        weight: secondWeight
      });
    }

    return (channel * first.alpha * firstWeight + other * second.alpha * secondWeight) / divisor;
  });
  const [one = 0, two = 0, three = 0] = channels;
  return {
    space,
    channels: [one, two, three],
    alpha: alpha * opacity
  } satisfies Color;
}
