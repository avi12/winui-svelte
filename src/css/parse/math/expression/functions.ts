import { degrees, isAngle, isPlainNumber, isSameMeasure, plainNumber, scaled } from "./quantity.ts";
import type { Quantity } from "./quantity.ts";

// CSS's math functions over quantities already folded. Each is given its
// arguments in order and returns null for ones it does not take.

const HALF_TURN = 180;
const QUARTER_TURN = 90;
const PAIR = 2;

/** How `round()` picks a multiple. */
export const RoundingStrategy = {
  NEAREST: "nearest",
  UP: "up",
  DOWN: "down",
  TO_ZERO: "to-zero"
} as const;

/** One of the strategies in `RoundingStrategy`. */
export type RoundingStrategy = (typeof RoundingStrategy)[keyof typeof RoundingStrategy];

type MathFunction = (quantities: readonly Quantity[]) => Quantity | null;

function areComparable(quantities: readonly Quantity[]) {
  const [first] = quantities;
  return first !== undefined && quantities.every(second => isSameMeasure({
    first,
    second
  }));
}

// A function over values of one measure, whose result has that measure.
function overSame({ count, apply }: {
  count?: number;
  apply(values: readonly number[]): number;
}) {
  return (quantities => {
    const [first] = quantities;
    const isCounted = count === undefined || quantities.length === count;
    const isTaken = isCounted && first !== undefined && areComparable(quantities);
    return isTaken ? {
      value: apply(quantities.map(({ value }) => value)),
      powers: first.powers
    } : null;
  }) satisfies MathFunction;
}

// A function over plain numbers; one missing at the end is `fallback`.
function overNumbers({ count, fallback, apply }: {
  count: number;
  fallback?: number;
  apply(values: readonly number[]): Quantity;
}) {
  return (quantities => {
    const least = fallback === undefined ? count : count - 1;
    const isCounted = quantities.length >= least && quantities.length <= count;
    const isTaken = isCounted && quantities.every(isPlainNumber);
    const values = quantities.map(({ value }) => value);
    return isTaken ? apply(values.length < count ? [...values, fallback ?? 0] : values) : null;
  }) satisfies MathFunction;
}

function toDegrees(radians: number) {
  return degrees(radians * HALF_TURN / Math.PI);
}

// sin(), cos() and tan() of an angle, or of a number of radians; exact on the quarter turns, where tan() is infinite.
function trigonometric({ apply, quarters }: {
  apply(radians: number): number;
  /** The results at 0, 90, 180 and 270 degrees. */
  quarters: readonly [number, number, number, number];
}) {
  return (quantities => {
    const [angle] = quantities;
    const isTaken = angle !== undefined && quantities.length === 1 && (isAngle(angle) || isPlainNumber(angle));
    if (!isTaken) {
      return null;
    }

    const isInDegrees = isAngle(angle);
    const turned = angle.value / QUARTER_TURN % quarters.length;
    const exact = isInDegrees ? quarters[turned < 0 ? turned + quarters.length : turned] : undefined;
    const radians = isInDegrees ? angle.value * Math.PI / HALF_TURN : angle.value;
    return plainNumber(exact ?? apply(radians));
  }) satisfies MathFunction;
}

function modulus(values: readonly number[]) {
  const [value = 0, step = 0] = values;
  const isUnbounded = !Number.isFinite(step) && Number.isFinite(value);
  if (isUnbounded) {
    const hasSameSign = value === 0 || Math.sign(value) === Math.sign(step);
    return hasSameSign ? value : Number.NaN;
  }

  return value - step * Math.floor(value / step);
}

function arctangent(quantities: readonly Quantity[]) {
  const [y, x] = quantities;
  const isTaken = y !== undefined && x !== undefined && quantities.length === PAIR && areComparable(quantities);
  return isTaken ? toDegrees(Math.atan2(y.value, x.value)) : null;
}

function signOf(quantities: readonly Quantity[]) {
  const [quantity] = quantities;
  const isTaken = quantity !== undefined && quantities.length === 1;
  return isTaken ? plainNumber(Math.sign(quantity.value)) : null;
}

/** The functions whose arguments are all calculations; `clamp()`, `round()` and `progress()` also take a keyword. */
export const MATH_FUNCTIONS: ReadonlyMap<string, MathFunction> = new Map<string, MathFunction>([
  ["min", overSame({ apply: values => Math.min(...values) })],
  ["max", overSame({ apply: values => Math.max(...values) })],
  ["hypot", overSame({ apply: values => Math.hypot(...values) })],
  ["abs", overSame({
    count: 1,
    apply: ([value = 0]) => Math.abs(value)
  })],
  ["mod", overSame({
    count: PAIR,
    apply: modulus
  })],
  ["rem", overSame({
    count: PAIR,
    apply: ([value = 0, step = 0]) => value % step
  })],
  ["sign", signOf],
  ["sin", trigonometric({
    apply: Math.sin,
    quarters: [0, 1, 0, -1]
  })],
  ["cos", trigonometric({
    apply: Math.cos,
    quarters: [1, 0, -1, 0]
  })],
  ["tan", trigonometric({
    apply: Math.tan,
    quarters: [0, Number.POSITIVE_INFINITY, 0, Number.NEGATIVE_INFINITY]
  })],
  ["asin", overNumbers({
    count: 1,
    apply: ([value = 0]) => toDegrees(Math.asin(value))
  })],
  ["acos", overNumbers({
    count: 1,
    apply: ([value = 0]) => toDegrees(Math.acos(value))
  })],
  ["atan", overNumbers({
    count: 1,
    apply: ([value = 0]) => toDegrees(Math.atan(value))
  })],
  ["atan2", arctangent],
  ["pow", overNumbers({
    count: PAIR,
    apply: ([base = 0, exponent = 0]) => plainNumber(base ** exponent)
  })],
  ["sqrt", overNumbers({
    count: 1,
    apply: ([value = 0]) => plainNumber(Math.sqrt(value))
  })],
  ["exp", overNumbers({
    count: 1,
    apply: ([value = 0]) => plainNumber(Math.exp(value))
  })],
  ["log", overNumbers({
    count: PAIR,
    fallback: Math.E,
    apply: ([value = 0, base = Math.E]) => plainNumber(base === Math.E ? Math.log(value) : Math.log(value) / Math.log(base))
  })]
]);

/** `clamp(low, value, high)`; a null bound is `none`. */
export function clamped({ low, value, high }: {
  low: Quantity | null;
  value: Quantity;
  high: Quantity | null;
}) {
  const bounds = [low, high].filter(bound => bound !== null);
  const isTaken = areComparable([value, ...bounds]);
  return isTaken ? {
    value: Math.max(low?.value ?? Number.NEGATIVE_INFINITY, Math.min(value.value, high?.value ?? Number.POSITIVE_INFINITY)),
    powers: value.powers
  } satisfies Quantity : null;
}

// Rounding to an infinite step: everything goes to 0, but for what a strategy sends to the next multiple.
function roundedToInfinity({ strategy, value }: {
  strategy: RoundingStrategy;
  value: number;
}) {
  const isSentUp = strategy === RoundingStrategy.UP && value > 0;
  const isSentDown = strategy === RoundingStrategy.DOWN && value < 0;
  if (isSentUp) {
    return Number.POSITIVE_INFINITY;
  }

  return isSentDown ? Number.NEGATIVE_INFINITY : 0;
}

function roundedValue({ strategy, value, step }: {
  strategy: RoundingStrategy;
  value: number;
  step: number;
}) {
  const isStepInfinite = !Number.isFinite(step) && Number.isFinite(value);
  if (isStepInfinite) {
    return roundedToInfinity({
      strategy,
      value
    });
  }

  const isKept = !Number.isFinite(value) && Number.isFinite(step);
  if (isKept) {
    return value;
  }

  const size = Math.abs(step);
  const lower = Math.floor(value / size) * size;
  const upper = Math.ceil(value / size) * size;
  switch (strategy) {
    case RoundingStrategy.UP:
      return upper;
    case RoundingStrategy.DOWN:
      return lower;
    case RoundingStrategy.TO_ZERO:
      return value < 0 ? upper : lower;
    case RoundingStrategy.NEAREST:
      return value - lower < upper - value ? lower : upper;
    default:
      return strategy satisfies never;
  }
}

/** `round(strategy, value, step)`: the multiple of the step the strategy picks (of two as near, the higher). */
export function rounded({ strategy, value, step }: {
  strategy: RoundingStrategy;
  value: Quantity;
  step: Quantity;
}) {
  const isTaken = areComparable([value, step]);
  return isTaken ? {
    value: roundedValue({
      strategy,
      value: value.value,
      step: step.value
    }),
    powers: value.powers
  } satisfies Quantity : null;
}

/** `progress(value, start, end)`: where a value is between two others, from 0 to 1 unless `isClamped` is off. */
export function progressOf({ isClamped, values }: {
  isClamped: boolean;
  values: readonly Quantity[];
}) {
  const [value, start, end, ...rest] = values;
  const hasAll = value !== undefined && start !== undefined && end !== undefined && rest.length === 0;
  const isTaken = hasAll && areComparable(values);
  if (!isTaken) {
    return null;
  }

  const distance = value.value - start.value;
  const { value: share } = scaled({
    left: plainNumber(distance),
    right: plainNumber(end.value - start.value),
    power: -1
  });
  const known = distance === 0 ? 0 : share;
  return plainNumber(isClamped ? Math.min(Math.max(known, 0), 1) : known);
}
