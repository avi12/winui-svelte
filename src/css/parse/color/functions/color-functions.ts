import { parseColor } from "#src/css/parse/color/colors.js";
import { convertColor, Space } from "#src/css/parse/color/spaces/color-spaces.js";
import type { Color, Missing, Triple } from "#src/css/parse/color/spaces/color-spaces.js";
import { shownInSrgb } from "#src/css/parse/color/spaces/gamut.js";
import { parseNumber, parsePercent } from "#src/css/parse/math/values.js";
import { evaluateNumberCalc } from "#src/css/parse/math/calc.js";
import type { Resolver } from "#src/css/parse/color/read-color.js";
import { splitCommas, splitSlash, splitWords } from "#src/css/parse/syntax/split.js";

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
  /** Whether a saturation, a chroma or a color below 0 is 0, and a lightness stays in its range. */
  limits: (channels: Triple) => Triple;
}

const MAX_CHANNEL = 255;

const HEX_RADIX = 16;

const HEX_PAIR = 2;

const PERCENT = 100;

const FULL_TURN = 360;

const LAB_AB_RANGE = 125;

const LCH_CHROMA_RANGE = 150;

const OKLAB_AB_RANGE = 0.4;

const RGB_DIGITS = 6;

const NONE = "none";

const CHANNEL_COUNT = 3;

function unlimited(channels: Triple) {
  return channels;
}

function limitedPercentages([hue, second, third]: Triple) {
  return [hue, Math.max(0, second), third] as const;
}

function limitedLightness(most: number) {
  return ([lightness, second, third]: Triple) => [Math.min(most, Math.max(0, lightness)), second, third] as const;
}

function limitedPolar(most: number) {
  return ([lightness, chroma, hue]: Triple) => [Math.min(most, Math.max(0, lightness)), Math.max(0, chroma), hue] as const;
}

const SPECS = new Map<string, FunctionSpec>([
  ["rgb", {
    space: Space.SRGB,
    keywords: ["r", "g", "b"],
    scales: [MAX_CHANNEL, MAX_CHANNEL, MAX_CHANNEL],
    units: [MAX_CHANNEL, MAX_CHANNEL, MAX_CHANNEL],
    isLightnessFirst: false,
    limits: unlimited
  }],
  ["hsl", {
    space: Space.HSL,
    keywords: ["h", "s", "l"],
    scales: [FULL_TURN, PERCENT, PERCENT],
    units: [1, PERCENT, PERCENT],
    isLightnessFirst: false,
    limits: limitedPercentages
  }],
  ["hwb", {
    space: Space.HWB,
    keywords: ["h", "w", "b"],
    scales: [FULL_TURN, PERCENT, PERCENT],
    units: [1, PERCENT, PERCENT],
    isLightnessFirst: false,
    limits: unlimited
  }],
  ["lab", {
    space: Space.LAB,
    keywords: ["l", "a", "b"],
    scales: [PERCENT, LAB_AB_RANGE, LAB_AB_RANGE],
    units: [1, 1, 1],
    isLightnessFirst: true,
    limits: limitedLightness(PERCENT)
  }],
  ["lch", {
    space: Space.LCH,
    keywords: ["l", "c", "h"],
    scales: [PERCENT, LCH_CHROMA_RANGE, FULL_TURN],
    units: [1, 1, 1],
    isLightnessFirst: true,
    limits: limitedPolar(PERCENT)
  }],
  ["oklab", {
    space: Space.OKLAB,
    keywords: ["l", "a", "b"],
    scales: [1, OKLAB_AB_RANGE, OKLAB_AB_RANGE],
    units: [1, 1, 1],
    isLightnessFirst: true,
    limits: limitedLightness(1)
  }],
  ["oklch", {
    space: Space.OKLCH,
    keywords: ["l", "c", "h"],
    scales: [1, OKLAB_AB_RANGE, FULL_TURN],
    units: [1, 1, 1],
    isLightnessFirst: true,
    limits: limitedPolar(1)
  }]
]);

export const FUNCTION = /^([a-z][a-z0-9-]*)\((.*)\)$/isu;

const RELATIVE = /^from\s+/iu;

// `rgba()` and `hsla()` are other names of `rgb()` and `hsl()`.
const LEGACY_ALPHA_SUFFIX = /^(rgb|hsl)a$/u;

const RGB_KEYWORDS = ["r", "g", "b"] as const;
const XYZ_KEYWORDS = ["x", "y", "z"] as const;
const PREDEFINED_SPACES = new Map<string, readonly [Space, FunctionSpec["keywords"]]>([
  ["srgb", [Space.SRGB, RGB_KEYWORDS]],
  ["srgb-linear", [Space.SRGB_LINEAR, RGB_KEYWORDS]],
  ["display-p3", [Space.DISPLAY_P3, RGB_KEYWORDS]],
  ["display-p3-linear", [Space.DISPLAY_P3_LINEAR, RGB_KEYWORDS]],
  ["a98-rgb", [Space.A98_RGB, RGB_KEYWORDS]],
  ["prophoto-rgb", [Space.PROPHOTO_RGB, RGB_KEYWORDS]],
  ["rec2020", [Space.REC2020, RGB_KEYWORDS]],
  ["xyz", [Space.XYZ, XYZ_KEYWORDS]],
  ["xyz-d65", [Space.XYZ, XYZ_KEYWORDS]],
  ["xyz-d50", [Space.XYZ_D50, XYZ_KEYWORDS]]
]);

// `color()` names its space, after the origin color when there is one.
function predefinedSpec(space: string) {
  const known = PREDEFINED_SPACES.get(space.toLowerCase());
  return known === undefined ? null : {
    space: known[0],
    keywords: known[1],
    scales: [1, 1, 1],
    units: [1, 1, 1],
    isLightnessFirst: false,
    limits: unlimited
  } satisfies FunctionSpec;
}

function hex(value: number) {
  return Math.round(Math.min(MAX_CHANNEL, Math.max(0, value))).toString(HEX_RADIX).padStart(HEX_PAIR, "0").toUpperCase();
}

function digitsOf(color: Color) {
  return {
    channels: shownInSrgb(color).map(channel => hex(channel * MAX_CHANNEL)).join(""),
    alpha: color.alpha >= 1 ? "" : hex(color.alpha * MAX_CHANNEL)
  };
}

/** A color as XAML writes it, the alpha first. */
export function spellXaml(color: Color) {
  const { channels, alpha } = digitsOf(color);
  return `#${alpha}${channels}`;
}

/** A color as CSS writes it, the alpha last. */
export function spellCss(color: Color) {
  const { channels, alpha } = digitsOf(color);
  return `#${channels}${alpha}`;
}

const TRANSPARENT: Color = {
  space: Space.SRGB,
  channels: [0, 0, 0],
  alpha: 0
};

/** A color that needs no function to be resolved. */
export function plainColor(token: string) {
  const word = token.trim();
  const isTransparent = word.toLowerCase() === "transparent";
  if (isTransparent) {
    return TRANSPARENT;
  }

  const xaml = parseColor(word);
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
  const isNone = word === NONE;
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

  const isMath = word.includes("(");
  const substituted = word.replaceAll(/[a-z]+/gu, name => String(known.get(name) ?? name));
  return isMath ? evaluateNumberCalc(substituted) : null;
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

function isMissing(text: string) {
  return text.trim().toLowerCase() === NONE;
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
  const [isFirstMissing = false, isSecondMissing = false, isThirdMissing = false] = texts.map(isMissing);
  const missing: Missing = [isFirstMissing, isSecondMissing, isThirdMissing];
  return {
    space: spec.space,
    channels: spec.limits([first / unitFirst, second / unitSecond, third / unitThird]),
    alpha: Math.min(1, Math.max(0, alpha)),
    ...missing.includes(true) && {
       missing 
    },
    ...isMissing(alphaText ?? "") && {
       isAlphaMissing: true 
    }
  } satisfies Color;
}

// The channels of a call, less its origin and, for `color()`, its space.
interface Call {
  spec: FunctionSpec;
  texts: string[];
  alphaText: string | undefined;
}

// `fn(from <origin> channels / alpha)`: the origin's channels, by keyword, in the function's units.
function relativeColor({ call, origin, resolver }: {
  call: Call;
  origin: string;
  resolver: Resolver;
}) {
  const base = resolver.color(origin);
  const isMissingOrigin = base === null;
  if (isMissingOrigin) {
    return null;
  }

  const { spec } = call;
  const { channels: natural, alpha } = convertColor({
    color: base,
    space: spec.space
  });
  const known = new Map<string, number>([
    ...spec.keywords.map((keyword, index) => [keyword, (natural[index] ?? 0) * (spec.units[index] ?? 1)] as const),
    ["alpha", alpha]
  ]);
  return colorFromChannels({
    ...call,
    // An alpha left out is the origin's.
    alphaText: call.alphaText ?? "alpha",
    known
  });
}

/** Resolves a color function call to a plain color. */
export function functionColor({ name, body, resolver }: {
  name: string;
  body: string;
  resolver: Resolver;
}) {
  const [channels = "", alphaText] = splitSlash(body.replace(RELATIVE, ""));
  const isCommaSeparated = splitCommas(channels).length > 1;
  const words = isCommaSeparated ? splitCommas(channels) : splitWords(channels);
  const isRelative = RELATIVE.test(body);
  const origin = isRelative ? words.shift() ?? "" : "";
  const isPredefined = name === "color";
  const spec = isPredefined ? predefinedSpec(words.shift() ?? "") : SPECS.get(name.replace(LEGACY_ALPHA_SUFFIX, "$1"));
  const isUnknown = spec === undefined || spec === null;
  if (isUnknown) {
    return null;
  }

  const call: Call = {
    spec,
    texts: words,
    alphaText
  };
  return isRelative ? relativeColor({
    call,
    origin,
    resolver
  }) : colorFromChannels({
    ...call,
    known: new Map()
  });
}
