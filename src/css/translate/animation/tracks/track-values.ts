import type { Declaration, SourcePosition } from "#src/css/translate/types.js";

import type { TrackValue } from "#src/css/translate/animation/animation-tracks.js";
import { parseLength, parseNumber, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import { NOTATIONS } from "#src/css/parse/syntax/notation.js";
import { parseColor } from "#src/css/parse/color/colors.js";
import { DISCRETE_MEMBERS, discretePropertyOf, discreteValueOf, discreteWordsOf } from "#src/css/translate/animation/discrete-properties.js";

/** The types of an animated value. */
const TrackValueKind = {
  LENGTH: "length",
  NUMBER: "number",
  ANGLE: "angle"
} as const;

/** The types of an animated value. */
type TrackValueKind = (typeof TrackValueKind)[keyof typeof TrackValueKind];


const FUNCTION = /^([a-z][a-z0-9]*)\((.*)\)$/isu;

const TRANSFORM_PREFIX = "(UIElement.RenderTransform).(CompositeTransform.";

const SCALE_PREFIX = "Scale";

const IDENTITY = new Map<string, number>([
  ["TranslateX", 0],
  ["TranslateY", 0],
  ["ScaleX", 1],
  ["ScaleY", 1],
  ["Rotation", 0],
  ["SkewX", 0],
  ["SkewY", 0]
]);

/** What a property of the element's transform is when nothing sets it, or undefined for any other target. */
export function identityOf(target: string) {
  const isTransform = target.startsWith(TRANSFORM_PREFIX);
  return isTransform ? IDENTITY.get(target.slice(TRANSFORM_PREFIX.length, -1)) : undefined;
}

const COLOR_TARGETS = new Map([
  ["background-color", {
    target: "Background",
    brush: "background"
  }],
  ["color", {
    target: "Foreground",
    brush: "foreground"
  }],
  ["border-color", {
    target: "BorderBrush",
    brush: "borderBrush"
  }]
]);

export const NO_POSITION: SourcePosition = {
  line: 1,
  column: 1
};

/** Reports a problem with a keyframe declaration and gives null. */
type Fail = (message: string) => null;

interface Reading {
  declaration: Declaration;
  fail: Fail;
}

function doubleValue({ key, target, value }: {
  key: string;
  target: string;
  value: number;
}) {
  return {
    key,
    target,
    kind: TrackKind.DOUBLE,
    value
  } satisfies TrackValue;
}

function component({ name, value }: {
  name: string;
  value: number;
}) {
  return {
    ...doubleValue({
      key: name,
      target: `${TRANSFORM_PREFIX}${name})`,
      value
    }),
    isTransform: true
  } satisfies TrackValue;
}

type Contribution = readonly (readonly [string, number])[];

// What each function of a transform list contributes to the components of the
// CompositeTransform; two functions of one axis add (scales multiply) as CSS would.
const TRANSFORM_FUNCTIONS = new Map<string, {
  kind: typeof TrackValueKind.LENGTH | typeof TrackValueKind.NUMBER | typeof TrackValueKind.ANGLE;
  max: number;
  contribute(values: number[]): Contribution;
}>([
  ["translate", {
    kind: TrackValueKind.LENGTH,
    max: 2,
    contribute: ([x = 0, y = 0]) => [["TranslateX", x], ["TranslateY", y]]
  }],
  ["translatex", {
    kind: TrackValueKind.LENGTH,
    max: 1,
    contribute: ([x = 0]) => [["TranslateX", x]]
  }],
  ["translatey", {
    kind: TrackValueKind.LENGTH,
    max: 1,
    contribute: ([y = 0]) => [["TranslateY", y]]
  }],
  ["scale", {
    kind: TrackValueKind.NUMBER,
    max: 2,
    contribute: ([x = 1, y = x]) => [["ScaleX", x], ["ScaleY", y]]
  }],
  ["scalex", {
    kind: TrackValueKind.NUMBER,
    max: 1,
    contribute: ([x = 1]) => [["ScaleX", x]]
  }],
  ["scaley", {
    kind: TrackValueKind.NUMBER,
    max: 1,
    contribute: ([y = 1]) => [["ScaleY", y]]
  }],
  ["rotate", {
    kind: TrackValueKind.ANGLE,
    max: 1,
    contribute: ([angle = 0]) => [["Rotation", angle]]
  }],
  ["rotatez", {
    kind: TrackValueKind.ANGLE,
    max: 1,
    contribute: ([angle = 0]) => [["Rotation", angle]]
  }],
  ["skew", {
    kind: TrackValueKind.ANGLE,
    max: 2,
    contribute: ([x = 0, y = 0]) => [["SkewX", x], ["SkewY", y]]
  }],
  ["skewx", {
    kind: TrackValueKind.ANGLE,
    max: 1,
    contribute: ([x = 0]) => [["SkewX", x]]
  }],
  ["skewy", {
    kind: TrackValueKind.ANGLE,
    max: 1,
    contribute: ([y = 0]) => [["SkewY", y]]
  }]
]);

const ARGUMENT_PARSERS = {
  length: parseLength,
  number: parseNumber,
  angle: parseDegrees
} as const;

function combined({ name, before, amount }: {
  name: string;
  before: number | undefined;
  amount: number;
}) {
  const isScale = name.startsWith(SCALE_PREFIX);
  return isScale ? (before ?? 1) * amount : (before ?? 0) + amount;
}

// The components a `transform` list sets, or null after reporting why it cannot be animated.
function transformValues({ declaration, fail }: Reading) {
  const words = splitWords(declaration.value);
  const isNone = words.length === 1 && words[0]?.toLowerCase() === "none";
  if (isNone) {
    return [...IDENTITY].map(([name, value]) => component({
      name,
      value
    }));
  }

  const state = new Map<string, number>();
  for (const word of words) {
    const call = FUNCTION.exec(word);
    const spec = TRANSFORM_FUNCTIONS.get((call?.[1] ?? "").toLowerCase());
    const args = splitCommas(call?.[2] ?? "").map(argument => argument.trim());
    const parse = spec === undefined ? null : ARGUMENT_PARSERS[spec.kind];
    const values = parse === null ? [] : args.map(parse);
    const isReadable = spec !== undefined && args.length <= spec.max && !values.includes(null);
    if (!isReadable) {
      return fail(`transform: ${word} cannot be animated (a CompositeTransform animates translate(), scale(), rotate() and skew(), in px, numbers and deg)`);
    }

    for (const [name, amount] of spec.contribute(values.filter(value => value !== null))) {
      state.set(
        name, combined({
          name,
          before: state.get(name),
          amount
        })
      );
    }
  }

  return [...state].map(([name, value]) => component({
    name,
    value
  }));
}

// `translate` and `scale`: one or two numbers for the X and Y components; a
// missing second is 0 for a translation and the first for a scale.
function pairValues({ reading, names, parse, missing }: {
  reading: Reading;
  names: readonly [string, string];
  parse(token: string): number | null;
  missing(first: number): number;
}) {
  const { declaration, fail } = reading;
  const parsed = splitWords(declaration.value).map(parse);
  const numbers = parsed.filter(value => value !== null);
  const isValid = numbers.length === parsed.length && parsed.length >= 1 && parsed.length <= names.length;
  if (!isValid) {
    return fail(`${declaration.property}: expected one or two values, found "${declaration.value}"`);
  }

  const [first = 0, second = missing(first)] = numbers;
  return [first, second].map((value, i) => component({
    name: names[i] ?? "",
    value
  }));
}

function rotationValues({ declaration, fail }: Reading) {
  const degrees = parseDegrees(declaration.value.trim());
  const isAngle = degrees !== null;
  return isAngle ? [component({
    name: "Rotation",
    value: degrees
  })] : fail(`rotate: expected an angle, found "${declaration.value}"`);
}

function opacityValues({ declaration, fail }: Reading) {
  const word = declaration.value.trim();
  const amount = parseNumber(word);
  const isAmount = amount !== null;
  return isAmount ? [doubleValue({
    key: "Opacity",
    target: "Opacity",
    value: amount
  })] : fail(`opacity: expected a number, found "${word}": ${NOTATIONS.alpha.advice}`);
}

function sizeValues({ target, reading }: {
  target: string;
  reading: Reading;
}) {
  const { declaration, fail } = reading;
  const word = declaration.value.trim();
  const pixels = parseLength(word);
  const isLength = pixels !== null;
  return isLength ? [doubleValue({
    key: target,
    target,
    value: pixels
  })] : fail(`${declaration.property}: expected a length in px, found "${word}"`);
}

function colorValues({ declaration, fail }: Reading) {
  const spec = COLOR_TARGETS.get(declaration.property);
  const color = parseColor(declaration.value.trim());
  const isReadable = spec !== undefined && color !== null;
  if (!isReadable) {
    return fail(`${declaration.property}: a keyframe color must be written out (hex, rgb(), a name), not "${declaration.value}"`);
  }

  return [{
    key: spec.target,
    target: `${spec.target}.(SolidColorBrush.Color)`,
    kind: TrackKind.COLOR,
    value: color,
    brush: spec.brush
  } satisfies TrackValue];
}

// A keyword property steps: its WinUI member name is the value, and members of one WinUI property share its track.
function discreteValues({ declaration, fail }: Reading) {
  const member = declaration.property;
  const value = discreteValueOf({
    member,
    word: declaration.value
  });
  const property = discretePropertyOf(member);
  const isReadable = value !== undefined && property !== undefined;
  return isReadable ? [{
    key: property,
    target: property,
    kind: TrackKind.DISCRETE,
    value
  } satisfies TrackValue] : fail(`${member}: expected one of ${discreteWordsOf(member).join(", ")}, found "${declaration.value}"`);
}

// Each animatable property and how its value becomes WinUI values.
export const VALUES = new Map<string, (reading: Reading) => TrackValue[] | null>([
  ["opacity", opacityValues],
  ["width", reading => sizeValues({
    target: "Width",
    reading
  })],
  ["height", reading => sizeValues({
    target: "Height",
    reading
  })],
  ["transform", transformValues],
  ["translate", reading => pairValues({
    reading,
    names: ["TranslateX", "TranslateY"],
    parse: parseLength,
    missing: () => 0
  })],
  ["scale", reading => pairValues({
    reading,
    names: ["ScaleX", "ScaleY"],
    parse: parseNumber,
    missing: first => first
  })],
  ["rotate", rotationValues],
  ["background-color", colorValues],
  ["color", colorValues],
  ["border-color", colorValues],
  ...DISCRETE_MEMBERS.map(member => [member, discreteValues] as const)
]);


/** The kinds of value WinUI animates: a Double, a Color of a brush, or an enum or boolean member, which steps. */
export const TrackKind = {
  DOUBLE: "double",
  COLOR: "color",
  DISCRETE: "discrete"
} as const;

/** One of the kinds in `TrackKind`. */
export type TrackKind = (typeof TrackKind)[keyof typeof TrackKind];
