// The comparison operators of a range query (`width >= 600px`), written once for the media and container parsers.

/** The comparison operators of a range query. */
export const Comparison = {
  LESS: "<",
  AT_MOST: "<=",
  MORE: ">",
  AT_LEAST: ">=",
  EQUAL: "="
} as const;

/** The comparison operators of a range query. */
export type Comparison = (typeof Comparison)[keyof typeof Comparison];

/** Splits a range at its operators, keeping them: a pair gives three parts and a chain five. */
export const COMPARISON_PATTERN = /\s*(<=|>=|<|>|=)\s*/u;

/** The parts of `a < b`. */
export const RANGE_PAIR_PARTS = 3;

/** The parts of `a < b < c`. */
export const RANGE_CHAIN_PARTS = 5;

const FLIPPED: ReadonlyMap<string, Comparison> = new Map<string, Comparison>([
  [Comparison.LESS, Comparison.MORE],
  [Comparison.AT_MOST, Comparison.AT_LEAST],
  [Comparison.MORE, Comparison.LESS],
  [Comparison.AT_LEAST, Comparison.AT_MOST],
  [Comparison.EQUAL, Comparison.EQUAL]
]);

/** Whether the text is a comparison operator. */
export function isComparison(text: string): text is Comparison {
  return FLIPPED.has(text);
}

/** The operator seen from the other side of the comparison; an unknown one is equality. */
export function flipComparison(operator: string) {
  return FLIPPED.get(operator) ?? Comparison.EQUAL;
}
