import { IDENTITY, type Matrix, perspectiveMatrix, skewMatrix } from "./matrix.ts";
import type { Axes } from "./matrix.ts";
import { parseFactor } from "#src/css/translate/animation/motion-properties.js";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import { parseLength, parseNumber, parsePercent } from "#src/css/parse/math/values.js";

// What one function of a `transform` list (or `translate`, `rotate` and
// `scale` on their own) does, as data: a percentage stays one until the
// element's size is known.

/** The kinds of step a list is made of. */
export const StepKind = {
  TRANSLATE: "translate",
  ROTATE: "rotate",
  SCALE: "scale",
  MATRIX: "matrix"
} as const;

/** One of the kinds in `StepKind`. */
export type StepKind = (typeof StepKind)[keyof typeof StepKind];

/** A length in px plus a share of the element's size. */
export interface SizedLength {
  readonly pixels: number;
  readonly fraction: number;
}

/** A move along the axes; a percentage is of the element's own width or height. */
export interface TranslateStep {
  readonly kind: typeof StepKind.TRANSLATE;
  readonly x: SizedLength;
  readonly y: SizedLength;
  readonly z: number;
}

/** A turn about an axis. */
export interface RotateStep {
  readonly kind: typeof StepKind.ROTATE;
  readonly axis: Axes;
  readonly degrees: number;
}

/** A scale along the axes. */
export interface ScaleStep {
  readonly kind: typeof StepKind.SCALE;
  readonly factors: Axes;
}

/** A matrix that depends on no size (a skew, a perspective, `matrix()` and `matrix3d()`). */
interface MatrixStep {
  readonly kind: typeof StepKind.MATRIX;
  readonly matrix: Matrix;
}

/** One function of a list. */
export type SolidStep = TranslateStep | RotateStep | ScaleStep | MatrixStep;

const NONE = "none";
const SPACE_VALUES = 3;
const MINIMUM_PERSPECTIVE = 1;

/** The axes a turn may be named by. */
export const AXES: ReadonlyMap<string, Axes> = new Map([
  ["x", {
    x: 1,
    y: 0,
    z: 0
  }],
  ["y", {
    x: 0,
    y: 1,
    z: 0
  }],
  ["z", {
    x: 0,
    y: 0,
    z: 1
  }]
]);

/** A length in px or a percentage; null for anything else. */
export function parseSized(token: string) {
  const pixels = parseLength(token);
  const isLength = pixels !== null;
  if (isLength) {
    return {
      pixels,
      fraction: 0
    } satisfies SizedLength;
  }

  const fraction = parsePercent(token);
  return fraction === null ? null : {
    pixels: 0,
    fraction
  } satisfies SizedLength;
}

/** The move three written lengths make, or null where one is no length. */
export function translateStep([first = "0", second = "0", third = "0"]: readonly string[]) {
  const x = parseSized(first);
  const y = parseSized(second);
  const depth = parseLength(third);
  const isReadable = x !== null && y !== null && depth !== null;
  return isReadable ? {
    kind: StepKind.TRANSLATE,
    x,
    y,
    z: depth
  } satisfies TranslateStep : null;
}

/** A turn about an axis by a written angle. */
export function rotateStep({ axis, angle }: {
  axis: Axes | undefined;
  angle: string;
}) {
  const degrees = parseDegrees(angle);
  const isReadable = degrees !== null && axis !== undefined;
  return isReadable ? {
    kind: StepKind.ROTATE,
    axis,
    degrees
  } satisfies RotateStep : null;
}

/** A scale by one to three written factors. */
export function scaleStep([first = "1", second = first, third = "1"]: readonly string[]) {
  const [x, y, depth] = [first, second, third].map(parseFactor);
  const isReadable = typeof x === "number" && typeof y === "number" && typeof depth === "number";
  return isReadable ? {
    kind: StepKind.SCALE,
    factors: {
      x,
      y,
      z: depth
    }
  } satisfies ScaleStep : null;
}

function matrixStep(matrix: Matrix) {
  return {
    kind: StepKind.MATRIX,
    matrix
  } satisfies MatrixStep;
}

function numbersOf(args: readonly string[]) {
  const numbers = args.map(parseNumber).filter(value => value !== null);
  return numbers.length === args.length ? numbers : null;
}

/** The step of `matrix()`'s six numbers. */
export function planeMatrix(args: readonly string[]) {
  const numbers = numbersOf(args);
  const isUnreadable = numbers === null;
  if (isUnreadable) {
    return null;
  }

  const [acrossX = 1, downX = 0, acrossY = 0, downY = 1, moveX = 0, moveY = 0] = numbers;
  return matrixStep([acrossX, downX, 0, 0, acrossY, downY, 0, 0, 0, 0, 1, 0, moveX, moveY, 0, 1]);
}

/** The step of `matrix3d()`'s sixteen numbers. */
export function solidMatrix(args: readonly string[]) {
  const numbers = numbersOf(args);
  return numbers === null ? null : matrixStep(numbers);
}

/** The step of `rotate3d()`: an axis of three numbers and an angle. */
export function turnAbout(args: readonly string[]) {
  const [x, y, depth] = args.slice(0, SPACE_VALUES).map(parseNumber);
  const isAxis = typeof x === "number" && typeof y === "number" && typeof depth === "number";
  return rotateStep({
    axis: isAxis ? {
      x,
      y,
      z: depth
    } : undefined,
    angle: args.at(-1) ?? ""
  });
}

/** `translate`: one to three written lengths. */
export function readTranslate(words: readonly string[]) {
  return words.length > SPACE_VALUES ? null : translateStep(words);
}

/** `scale`: one to three written factors. */
export function readScale(words: readonly string[]) {
  return words.length > SPACE_VALUES ? null : scaleStep(words);
}

/** `rotate`: an angle about z, or an axis (its name or three numbers) and an angle, in either order. */
export function readRotate(words: readonly string[]) {
  const angle = words.find(word => word.toLowerCase().endsWith("deg")) ?? words.find(word => words.length === 1 && word === "0") ?? "";
  const axisWords = words.filter(word => word !== angle);
  const isNumbered = axisWords.length === SPACE_VALUES;
  if (isNumbered) {
    return turnAbout([...axisWords, angle]);
  }

  const [name = "z"] = axisWords;
  return axisWords.length > 1 ? null : rotateStep({
    axis: AXES.get(name.toLowerCase()),
    angle
  });
}

/** A slant by one or two written angles. */
export function skewStep(args: readonly string[]) {
  const [x = 0, y = 0] = args.map(parseDegrees);
  const isReadable = x !== null && y !== null;
  return isReadable ? matrixStep(
    skewMatrix({
      x,
      y
    })
  ) : null;
}

/** The distance `perspective()` and the `perspective` property take: px of at least one, or null for no perspective. */
export function parsePerspective(token: string) {
  const isNone = token.toLowerCase() === NONE;
  if (isNone) {
    return {
      distance: null
    };
  }

  const distance = parseLength(token);
  const isDistance = distance !== null && distance >= 0;
  return isDistance ? {
    distance: Math.max(distance, MINIMUM_PERSPECTIVE)
  } : null;
}

/** The step of `perspective()`. */
export function perspectiveStep([token = ""]: readonly string[]) {
  const parsed = parsePerspective(token);
  const isUnreadable = parsed === null;
  if (isUnreadable) {
    return null;
  }

  return matrixStep(parsed.distance === null ? IDENTITY : perspectiveMatrix(parsed.distance));
}

/** A sized length in px. */
export function resolvedLength({ length, whole }: {
  length: SizedLength;
  whole: number;
}) {
  return length.pixels + length.fraction * whole;
}
