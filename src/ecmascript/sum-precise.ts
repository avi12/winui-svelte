import type { BuiltIn, Invocation } from "./built-in.ts";
import { DONE, iteratorOf } from "./iterators/iterator-record.ts";

// A 64-bit float: 52 bits of fraction, then 11 of exponent, then the sign
const FRACTION_BITS = 52;
const EXPONENT_MASK = 0x7_ff;
const FRACTION_MASK = 2n ** 52n - 1n;
const HIDDEN_BIT = 2n ** 52n;
const PRECISION_BITS = 53;
// Two bits past the precision tell a tie from more and less than half
const GUARD_BITS = 2;
// The smallest float is 2 ** -1074: the exact sum is counted in it
const UNIT_EXPONENT = -1074;

/** The number as a whole count of the smallest float. */
function exactOf({ value, view }: {
  readonly value: number;
  readonly view: DataView;
}) {
  view.setFloat64(0, value);
  const bits = view.getBigUint64(0);
  const fraction = bits & FRACTION_MASK;
  const exponent = Number(bits >> BigInt(FRACTION_BITS)) & EXPONENT_MASK;
  const magnitude = exponent === 0 ? fraction : (fraction | HIDDEN_BIT) << BigInt(exponent - 1);
  return value < 0 ? -magnitude : magnitude;
}

/** The float nearest to a count of the smallest float; a tie goes to the even one. */
function nearestFloat(exact: bigint) {
  const magnitude = exact < 0n ? -exact : exact;
  const sign = exact < 0n ? -1 : 1;
  const surplus = magnitude.toString(2).length - PRECISION_BITS - GUARD_BITS;
  if (surplus <= 0) {
    return sign * Number(magnitude) * Number.MIN_VALUE;
  }

  const kept = magnitude >> BigInt(surplus);
  const isInexact = kept << BigInt(surplus) !== magnitude;
  const sticky = isInexact ? kept | 1n : kept;
  return sign * Number(sticky) * 2 ** (surplus + UNIT_EXPONENT);
}

/**
 * The exact sum of floats. Most of it is held as a few floats that do not
 * overlap (Shewchuk's grow-expansion, one addition for each per number); a
 * whole number of the smallest float holds what would overflow, and rounds
 * the sum once at the end.
 */
class ExactSum {
  private readonly view = new DataView(new ArrayBuffer(Float64Array.BYTES_PER_ELEMENT));
  private readonly parts: number[] = [];
  private overflowed = 0n;

  // Each part is replaced by what adding it lost, so no array is made per number
  add(value: number) {
    let high = value;
    let kept = 0;
    let iPart = 0;
    for (const part of this.parts) {
      const isLarger = Math.abs(high) >= Math.abs(part);
      const larger = isLarger ? high : part;
      const smaller = isLarger ? part : high;
      const sum = larger + smaller;
      if (!Number.isFinite(sum)) {
        this.overflowed += this.exact([...this.parts.slice(0, kept), high, ...this.parts.slice(iPart)]);
        this.parts.length = 0;
        return;
      }

      const low = smaller - (sum - larger);
      if (low !== 0) {
        this.parts[kept] = low;
        kept += 1;
      }

      high = sum;
      iPart += 1;
    }

    this.parts[kept] = high;
    this.parts.length = kept + 1;
  }

  total() {
    return nearestFloat(this.overflowed + this.exact(this.parts));
  }

  private exact(values: readonly number[]) {
    let exact = 0n;
    for (const value of values) {
      exact += exactOf({
        value,
        view: this.view
      });
    }

    return exact;
  }
}

function sumPrecise({ parameters: [items] }: Invocation) {
  const numbers = iteratorOf(items);
  const sum = new ExactSum();
  let hasNumber = false;
  // The infinities and NaN add up as floats do
  let special = 0;
  for (let value = numbers.step(); value !== DONE; value = numbers.step()) {
    if (typeof value !== "number") {
      numbers.abandon();
      throw new TypeError("Math.sumPrecise adds up numbers only");
    }

    if (!Number.isFinite(value)) {
      special += value;
      continue;
    }

    const isNegativeZero = Object.is(value, -0);
    if (!isNegativeZero) {
      hasNumber = true;
      sum.add(value);
    }
  }

  if (special !== 0) {
    return special;
  }

  return hasNumber ? sum.total() : -0;
}

/** `Math.sumPrecise`. */
export function sumBuiltIn() {
  return {
    owner: "Math",
    target: Math,
    name: "sumPrecise",
    length: 1,
    call: sumPrecise
  } satisfies BuiltIn;
}
