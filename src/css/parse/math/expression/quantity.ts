// A value while a math function is folded: a number and what it measures. The
// measures are powers, so 10px * 10px / 5px is a length and 10px / 5px a number.

const Measure = {
  LENGTH: 0,
  ANGLE: 1,
  TIME: 2,
  PERCENT: 3
} as const;
type Measure = (typeof Measure)[keyof typeof Measure];

const MEASURES: readonly Measure[] = [Measure.LENGTH, Measure.ANGLE, Measure.TIME, Measure.PERCENT];
const NO_POWERS = MEASURES.map(() => 0);
const MILLISECONDS_PER_SECOND = 1000;
// More digits are the noise of binary fractions (sin(180deg) is 1.2e-16)
const DECIMALS = 6;
// What browsers clamp an infinite length to
const LARGEST_VALUE = 33_554_400;

const UNITS = new Map([
  ["px", {
    measure: Measure.LENGTH,
    scale: 1
  }],
  ["deg", {
    measure: Measure.ANGLE,
    scale: 1
  }],
  ["ms", {
    measure: Measure.TIME,
    scale: 1
  }],
  ["s", {
    measure: Measure.TIME,
    scale: MILLISECONDS_PER_SECOND
  }],
  ["%", {
    measure: Measure.PERCENT,
    scale: 1
  }]
]);
const SPELLINGS: ReadonlyMap<Measure, string> = new Map([
  [Measure.LENGTH, "px"],
  [Measure.ANGLE, "deg"],
  [Measure.TIME, "ms"],
  [Measure.PERCENT, "%"]
]);

/** A number with the powers of what it measures (length, angle, time, percentage). */
export interface Quantity {
  readonly value: number;
  readonly powers: readonly number[];
}

function powersOf(measure: Measure) {
  return MEASURES.map(each => (each === measure ? 1 : 0));
}

/** A number with a unit as a quantity; null for a unit WinUI does not measure in. */
export function quantityOf({ amount, unit }: {
  amount: number;
  unit: string;
}) {
  const isBare = unit === "";
  if (isBare) {
    return plainNumber(amount);
  }

  const known = UNITS.get(unit.toLowerCase());
  return known === undefined ? null : {
    value: amount * known.scale,
    powers: powersOf(known.measure)
  } satisfies Quantity;
}

/** A number that measures nothing. */
export function plainNumber(value: number) {
  return {
    value,
    powers: NO_POWERS
  } satisfies Quantity;
}

/** An angle, in degrees. */
export function degrees(value: number) {
  return {
    value,
    powers: powersOf(Measure.ANGLE)
  } satisfies Quantity;
}

/** Whether two quantities measure the same thing, as a sum and a comparison need. */
export function isSameMeasure({ first, second }: {
  first: Quantity;
  second: Quantity;
}) {
  return first.powers.every((power, index) => power === second.powers[index]);
}

/** Whether a quantity is a plain number. */
export function isPlainNumber(quantity: Quantity) {
  return quantity.powers.every(power => power === 0);
}

/** Whether a quantity is an angle. */
export function isAngle(quantity: Quantity) {
  return isSameMeasure({
    first: quantity,
    second: degrees(0)
  });
}

/** Whether a quantity is a length. */
export function isLength(quantity: Quantity) {
  return quantity.powers.every((power, index) => power === (index === Measure.LENGTH ? 1 : 0));
}

/** The product of two quantities, or their quotient with `power` -1; each has the measures of both. */
export function scaled({ left, right, power }: {
  left: Quantity;
  right: Quantity;
  power: 1 | -1;
}) {
  return {
    value: power === 1 ? left.value * right.value : left.value / right.value,
    powers: left.powers.map((each, index) => each + power * (right.powers[index] ?? 0))
  } satisfies Quantity;
}

// The unit of a whole quantity: none for a number, null for a square length or a length per second.
function spellingOf(quantity: Quantity) {
  if (isPlainNumber(quantity)) {
    return "";
  }

  const measure = MEASURES.find(each => isSameMeasure({
    first: quantity,
    second: {
      value: 0,
      powers: powersOf(each)
    }
  }));
  return measure === undefined ? null : SPELLINGS.get(measure) ?? null;
}

/**
 * The number a math function comes to in a style: what is not a number is 0 and
 * an infinite one is the largest a length can be, as CSS says and browsers do.
 */
export function finite(value: number) {
  if (Number.isNaN(value)) {
    return 0;
  }

  const clamped = Math.min(Math.max(value, -LARGEST_VALUE), LARGEST_VALUE);
  return Number(clamped.toFixed(DECIMALS)) + 0;
}

/** A folded quantity as CSS writes it (`14px`, `0.5`, `90deg`, `200ms`, `20%`), or null for one no property takes. */
export function spelled(quantity: Quantity) {
  const unit = spellingOf(quantity);
  return unit === null ? null : `${finite(quantity.value)}${unit}`;
}
