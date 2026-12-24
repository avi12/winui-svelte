import { called } from "#src/ecmascript/test-support/case.js";
import type { BuiltInCase } from "#src/ecmascript/test-support/case.js";

const LARGEST = Number.MAX_VALUE;
const SMALLEST = Number.MIN_VALUE;

function sums({ name, rows }: {
  name: string;
  rows: readonly (readonly [readonly number[], number])[];
}) {
  return {
    name,
    run: () => rows.map(([numbers]) => Math.sumPrecise(numbers)),
    gives: rows.map(([, sum]) => sum)
  } satisfies BuiltInCase;
}

/** `Math.sumPrecise`. */
export const sumCases: readonly BuiltInCase[] = [
  sums({
    name: "a sum is rounded once",
    rows: [[[0.1, 0.2, 0.3], 0.6], [[1e20, 0.1, -1e20], 0.1], [[1, 2 ** -53, 2 ** -53], 1 + 2 ** -52], [[3], 3]]
  }), sums({
    name: "a tie goes to the even float, unless something tips it",
    rows: [
      [[1, 2 ** -53], 1],
      [[1, 2 ** -53, 2 ** -200], 1 + 2 ** -52],
      [[1, 2 ** -53, -(2 ** -200)], 1],
      [[1 + 2 ** -52, 2 ** -53], 1 + 2 ** -51],
      [[-1, -(2 ** -53), -(2 ** -200)], -1 - 2 ** -52]
    ]
  }), sums({
    name: "a sum may pass the largest float and come back",
    rows: [
      [[LARGEST, LARGEST, -LARGEST], LARGEST],
      [[1e308, 1e308, 0.1, 0.1, 1e30, 0.1, -1e30, -1e308, -1e308], 0.300_000_000_000_000_04],
      [[LARGEST, LARGEST], Infinity],
      [[-LARGEST, -LARGEST], -Infinity],
      [[LARGEST, 2 ** 969], LARGEST],
      [[LARGEST, 2 ** 970], Infinity],
      [[LARGEST, 2 ** 970, -SMALLEST], LARGEST]
    ]
  }), sums({
    name: "the smallest floats add up exactly",
    rows: [
      [[SMALLEST, SMALLEST], 2 * SMALLEST],
      [[SMALLEST, -SMALLEST], 0],
      [[2 ** -1022, -SMALLEST], 2 ** -1022 - SMALLEST],
      [[2 ** -1022, 2 ** -1022, SMALLEST], 2 ** -1021 + SMALLEST]
    ]
  }), sums({
    name: "zeros, infinities and NaN are as in the specification",
    rows: [
      [[], -0],
      [[-0, -0], -0],
      [[-0, 0], 0],
      [[1, -1], 0],
      [[Infinity, 1], Infinity],
      [[-Infinity, LARGEST, LARGEST], -Infinity],
      [[Infinity, -Infinity], NaN],
      [[NaN, Infinity], NaN]
    ]
  }), {
    name: "it takes any iterable",
    run: () => Math.sumPrecise(new Set([1, 2, 3])),
    gives: 6
  }, {
    name: "it closes the iterator at the first value that is no number",
    run: trace => called({
      method: Math.sumPrecise,
      self: Math,
      parameters: [trace.iterator({
        name: "a",
        values: [1, 2n, 3]
      })]
    }),
    throws: "TypeError",
    events: ["a.next", "a.next", "a.return"]
  }, {
    name: "it wants an iterable",
    run: () => [undefined, null, 1, {}, "12"].map(value => {
      try {
        return called({
          method: Math.sumPrecise,
          self: Math,
          parameters: [value]
        });
      } catch (error) {
        return error instanceof TypeError;
      }
    }),
    gives: [true, true, true, true, true]
  }
];
