import { parseLength, parseNumber, parsePercent } from "#src/css/parse/math/values.js";
import { z } from "zod";

// A `<length-percentage>` of a shape or a position: a share of the box it is
// measured against plus px. Sums of the two stay one of them, so `rect()`,
// `right 10px` and a `by` command are worked out before the size is known.

/** A length as a share of a box (`percent`, from 0 to 100) and px on top of it. */
export const LENGTH = z.object({
  percent: z.number(),
  pixels: z.number()
});

/** A length as a share of a box (`percent`, from 0 to 100) and px on top of it. */
export type Length = z.infer<typeof LENGTH>;

/** A place measured from the top left of a box. */
export const PLACE = z.object({
  x: LENGTH,
  y: LENGTH
});

/** A place measured from the top left of a box. */
export type Place = z.infer<typeof PLACE>;

/** The properties whose lengths are measured in a box once its size is known, so a `calc()` of theirs may hold a percentage. */
export const MEASURED_IN_BOX: ReadonlySet<string> = new Set([
  "clip-path",
  "mask",
  "mask-position",
  "mask-size",
  "object-position"
]);

const PERCENT_SCALE = 100;
const CALC = /^calc\((.*)\)$/isu;
const SUM_TERM = /(?:^|\s([+-])\s)\s*([^+\s](?:(?!\s[+-]\s).)*)/gsu;
const FACTORS = /\s*([*/])\s*/u;
const PRODUCT_OPERANDS = 3;

/** No length. */
export const ZERO: Length = {
  percent: 0,
  pixels: 0
};

/** The whole box. */
export const FULL: Length = {
  percent: PERCENT_SCALE,
  pixels: 0
};

/** A share of the box, from 0 to 1. */
export function shareOf(fraction: number) {
  return {
    percent: fraction * PERCENT_SCALE,
    pixels: 0
  } satisfies Length;
}

/** The first length and `scale` times the second: a sum, or a difference with a scale of -1. */
export function plus({ first, second, scale = 1 }: {
  first: Length;
  second: Length;
  scale?: number;
}) {
  return {
    percent: first.percent + scale * second.percent + 0,
    pixels: first.pixels + scale * second.pixels + 0
  } satisfies Length;
}

/** What is left of the first length without the second. */
export function minus({ first, second }: {
  first: Length;
  second: Length;
}) {
  return plus({
    first,
    second,
    scale: -1
  });
}

// `50%`, `10px`, `2 * 10px` or `100% / 3`: one term of a sum.
function termOf(text: string) {
  const parts = text.trim().split(FACTORS);
  const [first = "", operator = "", second = ""] = parts;
  const isPlain = parts.length === 1;
  if (isPlain) {
    return plainLength(first);
  }

  const isProduct = parts.length === PRODUCT_OPERANDS;
  if (!isProduct) {
    return null;
  }

  const [length, factor] = parseNumber(first) === null || operator === "/" ? [plainLength(first), parseNumber(second)] : [plainLength(second), parseNumber(first)];
  const isUsable = length !== null && factor !== null && !(operator === "/" && factor === 0);
  return isUsable ? plus({
    first: ZERO,
    second: length,
    scale: operator === "/" ? 1 / factor : factor
  }) : null;
}

function plainLength(word: string) {
  const fraction = parsePercent(word);
  const isPercent = fraction !== null;
  if (isPercent) {
    return shareOf(fraction);
  }

  const pixels = parseLength(word);
  return pixels === null ? null : {
    percent: 0,
    pixels
  } satisfies Length;
}

// `calc()` of percentages and px, which only the size of the box settles.
function calcLength(inner: string) {
  let sum = ZERO;
  const terms = [...inner.trim().matchAll(SUM_TERM)];
  for (const [, sign, text = ""] of terms) {
    const term = termOf(text);
    const isTermMissing = term === null;
    if (isTermMissing) {
      return null;
    }

    sum = plus({
      first: sum,
      second: term,
      scale: sign === "-" ? -1 : 1
    });
  }

  return terms.length === 0 ? null : sum;
}

/** A length in px, a percentage or a `calc()` of the two; null for anything else. */
export function lengthOf(word: string) {
  const plain = plainLength(word);
  const inner = plain === null ? CALC.exec(word)?.[1] : undefined;
  return inner === undefined ? plain : calcLength(inner);
}

/** The words as lengths, or null when one is not. */
export function lengthsOf(words: readonly string[]) {
  const lengths = words.map(word => lengthOf(word));
  return lengths.every(length => length !== null) ? lengths : null;
}

/** The length in px, its share taken of `reference`. */
export function lengthPixels({ length, reference }: {
  length: Length;
  reference: number;
}) {
  return length.percent / PERCENT_SCALE * reference + length.pixels;
}

/** What a percentage of a circle's radius is of: the root of the mean of the squares of the sides. */
export function diagonalOf({ width, height }: {
  width: number;
  height: number;
}) {
  return Math.sqrt((width * width + height * height) / 2);
}
