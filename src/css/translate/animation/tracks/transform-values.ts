import type { TrackValue } from "#src/css/translate/animation/animation-tracks.js";
import type { Reading } from "./track-values.ts";
import { parseFactor } from "#src/css/translate/animation/motion-properties.js";
import { TrackKind } from "./track-kind.ts";
import { AXES } from "./turn-axes.ts";
import { FUNCTION } from "#src/css/translate/transform/transform-functions.js";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import { parseLength, parsePercent, splitCommas, splitWords } from "#src/css/parse/math/values.js";

// What a keyframe's transform is: an amount for each component of WinUI's
// CompositeTransform, or of its CompositeTransform3D where a keyframe of the
// animation has a third dimension.

const PLANE_PREFIX = "(UIElement.RenderTransform).(CompositeTransform.";
const SOLID_PREFIX = "(UIElement.Transform3D).(CompositeTransform3D.";
const SCALE_PREFIX = "Scale";
const SKEW_PREFIX = "Skew";
const NONE = "none";
const TURN_WORDS = 2;

/** A component and what it is when nothing sets it. */
const PLANE_IDENTITY = new Map<string, number>([
  ["TranslateX", 0],
  ["TranslateY", 0],
  ["ScaleX", 1],
  ["ScaleY", 1],
  ["Rotation", 0],
  ["SkewX", 0],
  ["SkewY", 0]
]);
const SOLID_IDENTITY = new Map<string, number>([
  ["TranslateZ", 0],
  ["ScaleZ", 1],
  ["RotationX", 0],
  ["RotationY", 0]
]);

// A CompositeTransform3D turns about x and y the other way than CSS (and than UIElement.Rotation).
const MIRRORED = new Set(["RotationX", "RotationY"]);
const SOLID_NAMES = new Map([["Rotation", "RotationZ"]]);

/** The target of a component of the element's RenderTransform. */
export function targetOfComponent(name: string) {
  return `${PLANE_PREFIX}${name})`;
}

/** The component of the element's transform a target is, or undefined for any other target. */
export function componentOf(target: string) {
  return target.startsWith(PLANE_PREFIX) ? target.slice(PLANE_PREFIX.length, -1) : undefined;
}

/** What a property of the element's transform is when nothing sets it, or undefined for any other target. */
export function identityOf(target: string) {
  const name = componentOf(target) ?? "";
  return PLANE_IDENTITY.get(name) ?? SOLID_IDENTITY.get(name);
}

/** Whether a component of the transform needs the third dimension. */
export function isSolidTarget(target: string) {
  return SOLID_IDENTITY.has(componentOf(target) ?? "");
}

/** A component as CompositeTransform3D names it and the sign its values change by; null for a skew, which it has not. */
export function solidTargetName(name: string) {
  return name.startsWith(SKEW_PREFIX) ? null : {
    name: SOLID_NAMES.get(name) ?? name,
    sign: MIRRORED.has(name) ? -1 : 1
  };
}

/** The 3D counterpart of a component's target and whether its values change sign; null for a skew, which has none. */
export function solidTargetOf(target: string) {
  const solid = solidTargetName(componentOf(target) ?? "");
  return solid === null ? null : {
    target: `${SOLID_PREFIX}${solid.name})`,
    isMirrored: solid.sign < 0
  };
}

/** An amount of a component: a number (px, a factor, degrees) and a share of the element's width or height. */
export interface Amount {
  readonly value: number;
  readonly share: number;
}

type Contribution = readonly (readonly [string, number])[];

interface FunctionSpec {
  readonly max: number;
  parse(token: string): Amount | null;
  contribute(values: readonly number[]): Contribution;
}

function plain(value: number | null) {
  return value === null ? null : {
    value,
    share: 0
  } satisfies Amount;
}

function parseSizedAmount(token: string) {
  const share = parsePercent(token);
  return plain(parseLength(token)) ?? (share === null ? null : {
    value: 0,
    share
  } satisfies Amount);
}

const SIZED = { parse: parseSizedAmount };
const DEPTH = { parse: (token: string) => plain(parseLength(token)) };
const FACTOR = { parse: (token: string) => plain(parseFactor(token)) };
const ANGLE = { parse: (token: string) => plain(parseDegrees(token)) };

// What each function of a transform list contributes to the components of the
// CompositeTransform; two functions of one axis add (scales multiply) as CSS would.
const FUNCTIONS = new Map<string, FunctionSpec>([
  ["translate", {
    ...SIZED,
    max: 2,
    contribute: ([x = 0, y = 0]) => [["TranslateX", x], ["TranslateY", y]]
  }],
  ["translatex", {
    ...SIZED,
    max: 1,
    contribute: ([x = 0]) => [["TranslateX", x]]
  }],
  ["translatey", {
    ...SIZED,
    max: 1,
    contribute: ([y = 0]) => [["TranslateY", y]]
  }],
  ["translatez", {
    ...DEPTH,
    max: 1,
    contribute: ([depth = 0]) => [["TranslateZ", depth]]
  }],
  ["translate3d", {
    ...SIZED,
    max: 3,
    contribute: ([x = 0, y = 0, depth = 0]) => [["TranslateX", x], ["TranslateY", y], ["TranslateZ", depth]]
  }],
  ["scale", {
    ...FACTOR,
    max: 2,
    contribute: ([x = 1, y = x]) => [["ScaleX", x], ["ScaleY", y]]
  }],
  ["scalex", {
    ...FACTOR,
    max: 1,
    contribute: ([x = 1]) => [["ScaleX", x]]
  }],
  ["scaley", {
    ...FACTOR,
    max: 1,
    contribute: ([y = 1]) => [["ScaleY", y]]
  }],
  ["scalez", {
    ...FACTOR,
    max: 1,
    contribute: ([depth = 1]) => [["ScaleZ", depth]]
  }],
  ["scale3d", {
    ...FACTOR,
    max: 3,
    contribute: ([x = 1, y = 1, depth = 1]) => [["ScaleX", x], ["ScaleY", y], ["ScaleZ", depth]]
  }],
  ...[["rotate", "Rotation"], ["rotatex", "RotationX"], ["rotatey", "RotationY"], ["rotatez", "Rotation"]].map(([name = "", component = ""]) => [name, {
    ...ANGLE,
    max: 1,
    contribute: ([angle = 0]: readonly number[]) => [[component, angle] as const]
  }] as const),
  ["skew", {
    ...ANGLE,
    max: 2,
    contribute: ([x = 0, y = 0]) => [["SkewX", x], ["SkewY", y]]
  }],
  ["skewx", {
    ...ANGLE,
    max: 1,
    contribute: ([x = 0]) => [["SkewX", x]]
  }],
  ["skewy", {
    ...ANGLE,
    max: 1,
    contribute: ([y = 0]) => [["SkewY", y]]
  }]
]);

function valueOf({ name, amount }: {
  name: string;
  amount: Amount;
}) {
  return {
    key: name,
    target: targetOfComponent(name),
    kind: TrackKind.DOUBLE,
    value: amount.value,
    ...amount.share === 0 ? {} : { share: amount.share },
    isTransform: true
  } satisfies TrackValue;
}

/** Two amounts of one component as one: scales multiply, everything else adds. */
export function combinedAmount({ name, first, second }: {
  name: string;
  first: Amount;
  second: Amount;
}) {
  const isScale = name.startsWith(SCALE_PREFIX);
  return isScale ? {
    value: first.value * second.value,
    share: 0
  } satisfies Amount : {
    value: first.value + second.value,
    share: first.share + second.share
  } satisfies Amount;
}

// `rotate3d(0, 1, 0, 40deg)` where the axis is x, y or z, which is all a CompositeTransform3D turns about.
function turnedAbout(args: readonly string[]) {
  const angle = parseDegrees(args.at(-1) ?? "");
  const axis = AXES.get(args.slice(0, -1).map(Number).join());
  const isReadable = angle !== null && axis !== undefined;
  return isReadable ? [[axis.component, {
    value: angle * axis.sign,
    share: 0
  } satisfies Amount] as const] : null;
}

// The components one function sets, or null where it is none a keyframe can hold.
function contributions(word: string) {
  const call = FUNCTION.exec(word);
  const name = (call?.[1] ?? "").toLowerCase();
  const args = splitCommas(call?.[2] ?? "").map(argument => argument.trim());
  const isTurnAbout = name === "rotate3d";
  if (isTurnAbout) {
    return turnedAbout(args);
  }

  const spec = FUNCTIONS.get(name);
  const amounts = spec === undefined ? [] : args.map(spec.parse);
  const read = amounts.filter(amount => amount !== null);
  const isReadable = spec !== undefined && args.length <= spec.max && read.length === amounts.length;
  if (!isReadable) {
    return null;
  }

  const shares = new Map(spec.contribute(read.map(({ share }) => share)));
  return spec.contribute(read.map(({ value }) => value)).map(([component, value]) => [component, {
    value,
    share: component.startsWith(SCALE_PREFIX) ? 0 : shares.get(component) ?? 0
  } satisfies Amount] as const);
}

function refusal(word: string) {
  const isPerspective = word.toLowerCase().startsWith("perspective(");
  return isPerspective
    ? `transform: ${word} cannot be animated: write the perspective property on the element around this one`
    : `transform: ${word} cannot be animated (WinUI animates translate(), scale(), rotate() and skew(), and in 3D rotateX(), rotateY(), translateZ() and scaleZ(), in px, percentages, numbers and deg)`;
}

/** The components a `transform` list sets, or null after reporting why it cannot be animated. */
export function transformValues({ declaration, fail }: Reading) {
  const words = splitWords(declaration.value);
  const isNone = words.length === 1 && words[0]?.toLowerCase() === NONE;
  if (isNone) {
    return [...PLANE_IDENTITY].map(([name, value]) => valueOf({
      name,
      amount: {
        value,
        share: 0
      }
    }));
  }

  const state = new Map<string, Amount>();
  for (const word of words) {
    const found = contributions(word);
    const isRefused = found === null;
    if (isRefused) {
      return fail(refusal(word));
    }

    for (const [name, second] of found) {
      const first = state.get(name);
      state.set(
        name, first === undefined ? second : combinedAmount({
        name,
        first,
        second
      })
      );
    }
  }

  return [...state].map(([name, amount]) => valueOf({
    name,
    amount
  }));
}

// `translate` and `scale` as the function of that name, and `none` as nothing moved.
function asFunction({ reading, name, count }: {
  reading: Reading;
  name: string;
  count: number;
}) {
  const { declaration, fail } = reading;
  const words = splitWords(declaration.value);
  const isNone = words[0]?.toLowerCase() === NONE;
  const isSolid = words.length === count + 1;
  const listed = isNone ? "none" : `${name}${isSolid ? "3d" : ""}(${words.join(", ")})`;
  return transformValues({
    declaration: {
      ...declaration,
      value: listed
    },
    fail: () => fail(`${name}: expected none or one to three values, found "${declaration.value}"`)
  })?.filter(({ key }) => !isNone || key.toLowerCase().startsWith(name)) ?? null;
}

/** `translate` in a keyframe. */
export function translateValues(reading: Reading) {
  return asFunction({
    reading,
    name: "translate",
    count: 2
  });
}

/** `scale` in a keyframe. */
export function scaleValues(reading: Reading) {
  return asFunction({
    reading,
    name: "scale",
    count: 2
  });
}

/** `rotate` in a keyframe: an angle, or the axis x, y or z and an angle. */
export function rotateValues({ declaration, fail }: Reading) {
  const words = splitWords(declaration.value.trim());
  const isNone = words[0]?.toLowerCase() === NONE;
  const angle = isNone ? 0 : parseDegrees(words.find(word => parseDegrees(word) !== null) ?? "");
  const axis = words.find(word => parseDegrees(word) === null && !isNone) ?? "z";
  const component = new Map([["x", "RotationX"], ["y", "RotationY"], ["z", "Rotation"]]).get(axis.toLowerCase());
  const isReadable = angle !== null && component !== undefined && words.length <= TURN_WORDS;
  return isReadable ? [valueOf({
    name: component,
    amount: {
      value: angle,
      share: 0
    }
  })] : fail(`rotate: expected none, an angle, or x, y or z and an angle, found "${declaration.value}"`);
}
