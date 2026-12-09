import { convertColor, Space } from "./color-spaces.ts";
import type { Color, Triple } from "./color-spaces.ts";
import { parseColor } from "./colors.ts";
import { parseNumber, parsePercent } from "#src/css/parse/math/values.js";
import { evaluateNumberCalc } from "#src/css/parse/math/calc.js";
import type { Resolver } from "./modern-colors.ts";

import { splitSlash, splitWords } from "#src/css/parse/syntax/split.js";

/** The custom properties the sheet defines, by name, for a relative color whose origin is a `var()`. */
export type VariableLookup = ReadonlyMap<string, string>;

/** A color function: its space, the channel keywords of relative syntax, and the size of a percentage. */
interface FunctionSpec {
  space: Space;
  keywords: readonly [string, string, string];
  /** What 100% of each channel is, in the CSS unit of the channel. */
  scales: Triple;
  /** How many CSS units one natural unit of each channel is (rgb is 0 to 255, hsl's s and l are 0 to 100). */
  units: Triple;
  /** Whether the first channel is a lightness, which is written as a number. */
  isLightnessFirst: boolean;
}

const MAX_CHANNEL = 255;

const HEX_RADIX = 16;

const HEX_PAIR = 2;

const PERCENT = 100;

export const FULL_TURN = 360;

export const HALF = 1 / 2;

export const HALF_TURN = FULL_TURN * HALF;

const LAB_AB_RANGE = 125;

const LCH_CHROMA_RANGE = 150;

const OKLAB_AB_RANGE = 0.4;

const RGB_DIGITS = 6;

const CHANNEL_COUNT = 3;

const SPECS = new Map<string, FunctionSpec>([
  ["rgb", {
    space: Space.SRGB,
    keywords: ["r", "g", "b"],
    scales: [MAX_CHANNEL, MAX_CHANNEL, MAX_CHANNEL],
    units: [MAX_CHANNEL, MAX_CHANNEL, MAX_CHANNEL],
    isLightnessFirst: false
  }],
  ["hsl", {
    space: Space.HSL,
    keywords: ["h", "s", "l"],
    scales: [FULL_TURN, PERCENT, PERCENT],
    units: [1, PERCENT, PERCENT],
    isLightnessFirst: false
  }],
  ["hwb", {
    space: Space.HWB,
    keywords: ["h", "w", "b"],
    scales: [FULL_TURN, PERCENT, PERCENT],
    units: [1, PERCENT, PERCENT],
    isLightnessFirst: false
  }],
  ["lab", {
    space: Space.LAB,
    keywords: ["l", "a", "b"],
    scales: [PERCENT, LAB_AB_RANGE, LAB_AB_RANGE],
    units: [1, 1, 1],
    isLightnessFirst: true
  }],
  ["lch", {
    space: Space.LCH,
    keywords: ["l", "c", "h"],
    scales: [PERCENT, LCH_CHROMA_RANGE, FULL_TURN],
    units: [1, 1, 1],
    isLightnessFirst: true
  }],
  ["oklab", {
    space: Space.OKLAB,
    keywords: ["l", "a", "b"],
    scales: [1, OKLAB_AB_RANGE, OKLAB_AB_RANGE],
    units: [1, 1, 1],
    isLightnessFirst: true
  }],
  ["oklch", {
    space: Space.OKLCH,
    keywords: ["l", "c", "h"],
    scales: [1, OKLAB_AB_RANGE, FULL_TURN],
    units: [1, 1, 1],
    isLightnessFirst: true
  }]
]);

export const FUNCTION = /^([a-z][a-z0-9-]*)\((.*)\)$/isu;

const RELATIVE = /^from\s+/iu;

function hex(value: number) {
  return Math.round(Math.min(MAX_CHANNEL, Math.max(0, value))).toString(HEX_RADIX).padStart(HEX_PAIR, "0").toUpperCase();
}

/** A color written the way the translator reads it. */
export function spell(color: Color) {
  const [red, green, blue] = convertColor({
    color,
    space: Space.SRGB
  }).channels;
  const alphaPart = color.alpha >= 1 ? "" : hex(color.alpha * MAX_CHANNEL);
  return `#${alphaPart}${hex(red * MAX_CHANNEL)}${hex(green * MAX_CHANNEL)}${hex(blue * MAX_CHANNEL)}`;
}

// The sRGB color of a token parseColor reads.
/** A color that needs no function to be resolved. */
export function plainColor(token: string) {
  const xaml = parseColor(token.trim());
  const isUnreadable = xaml === null;
  if (isUnreadable) {
    return null;
  }

  const digits = xaml.slice(1);
  const offset = digits.length > RGB_DIGITS ? HEX_PAIR : 0;
  function channel(index: number) {
    const start = offset + index * HEX_PAIR;
    return Number.parseInt(digits.slice(start, start + HEX_PAIR), HEX_RADIX) / MAX_CHANNEL;
  }

  return {
    space: Space.SRGB,
    channels: [channel(0), channel(1), channel(2)],
    alpha: offset === 0 ? 1 : Number.parseInt(digits.slice(0, HEX_PAIR), HEX_RADIX) / MAX_CHANNEL
  } satisfies Color;
}

function isNumber(value: number | null | undefined): value is number {
  return typeof value === "number";
}

// A channel written as a number, a percentage of `scale`, `none`, or a keyword of the origin color.
function channelValue({ text, scale, known }: {
  text: string;
  scale: number;
  known: ReadonlyMap<string, number>;
}) {
  const word = text.trim().toLowerCase();
  const isNone = word === "none";
  if (isNone) {
    return 0;
  }

  const keyword = known.get(word);
  const isKeyword = keyword !== undefined;
  if (isKeyword) {
    return keyword;
  }

  const percent = parsePercent(word);
  const isPercent = percent !== null;
  if (isPercent) {
    return percent * scale;
  }

  const number = parseNumber(word.replace(/deg$/u, ""));
  const isNumeric = number !== null;
  if (isNumeric) {
    return number;
  }

  const isCalc = word.startsWith("calc(");
  const substituted = word.replaceAll(/[a-z]+/gu, name => String(known.get(name) ?? name));
  return isCalc ? evaluateNumberCalc(substituted) : null;
}

// A value read as a number or a keyword, never as a share of a scale.
function unscaledValue({ text, known }: {
  text: string;
  known: ReadonlyMap<string, number>;
}) {
  const isPercent = parsePercent(text.trim()) !== null;
  return isPercent ? null : channelValue({
    text,
    scale: 1,
    known
  });
}

function colorFromChannels({ spec, texts, alphaText, known }: {
  spec: FunctionSpec;
  texts: readonly string[];
  alphaText: string | undefined;
  known: ReadonlyMap<string, number>;
}) {
  const values = texts.map((text, index) => {
    const isPercentLightness = index === 0 && spec.isLightnessFirst && parsePercent(text.trim()) !== null;
    return isPercentLightness ? null : channelValue({
      text,
      scale: spec.scales[index] ?? 1,
      known
    });
  });
  const alpha = alphaText === undefined ? 1 : unscaledValue({
    text: alphaText,
    known
  });
  const [first, second, third] = values;
  const isShaped = values.length === CHANNEL_COUNT;
  const hasEvery = isNumber(first) && isNumber(second) && isNumber(third) && isNumber(alpha);
  const isReadable = isShaped && hasEvery;
  if (!isReadable) {
    return null;
  }

  const [unitFirst, unitSecond, unitThird] = spec.units;
  return {
    space: spec.space,
    channels: [first / unitFirst, second / unitSecond, third / unitThird],
    alpha
  } satisfies Color;
}

function originColor({ text, resolver }: {
  text: string;
  resolver: Resolver;
}) {
  const substituted = text.replaceAll(VARIABLE, (whole, name: string) => resolver.lookup.get(name) ?? whole);
  return resolver.color(substituted);
}

// `fn(from <origin> channels / alpha)`: the origin's channels, by keyword, in the function's units.
function relativeColor({ spec, body, resolver }: {
  spec: FunctionSpec;
  body: string;
  resolver: Resolver;
}) {
  const [channels = "", alphaText] = splitSlash(body.replace(RELATIVE, ""));
  const words = splitWords(channels);
  const [origin = "", ...texts] = words;
  const base = originColor({
    text: origin,
    resolver
  });
  const isMissing = base === null;
  if (isMissing) {
    return null;
  }

  const { channels: natural, alpha } = convertColor({
    color: base,
    space: spec.space
  });
  const known = new Map<string, number>([
    ...spec.keywords.map((keyword, index) => [keyword, (natural[index] ?? 0) * (spec.units[index] ?? 1)] as const),
    ["alpha", alpha]
  ]);
  return colorFromChannels({
    spec,
    texts,
    alphaText,
    known
  });
}

/** Resolves a color function call to a plain color. */
export function functionColor({ name, body, resolver }: {
  name: string;
  body: string;
  resolver: Resolver;
}) {
  const spec = SPECS.get(name);
  const isUnknown = spec === undefined;
  if (isUnknown) {
    return null;
  }

  if (RELATIVE.test(body)) {
    return relativeColor({
      spec,
      body,
      resolver
    });
  }

  const [channels = "", alphaText] = splitSlash(body);
  return colorFromChannels({
    spec,
    texts: splitWords(channels),
    alphaText,
    known: new Map()
  });
}


const VARIABLE = /var\(\s*(--[\w-]+)\s*\)/gu;
