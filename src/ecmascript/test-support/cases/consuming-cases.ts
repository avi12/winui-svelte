import { called } from "#src/ecmascript/test-support/case.js";
import type { BuiltInCase } from "#src/ecmascript/test-support/case.js";

/** `Iterator.prototype.join` and `Iterator.prototype.includes`. */
export const consumingCases: readonly BuiltInCase[] = [
  {
    name: "join puts a comma between the values, and nothing for null and undefined",
    run: () => [1, null, "b", undefined].values().join(),
    gives: "1,,b,"
  }, {
    name: "join takes any separator and makes a string of it",
    run: () => [[1, 2].values().join(" - "), [1, 2].values().join(""), called({
      method: Iterator.prototype.join,
      self: [1, 2].values(),
      parameters: [null]
    })],
    gives: ["1 - 2", "12", "1null2"]
  }, {
    name: "join of nothing is empty",
    run: () => [].values().join("-"),
    gives: ""
  }, {
    name: "join closes its iterator for a separator that has no string",
    run: trace => called({
      method: Iterator.prototype.join,
      self: trace.iterator({
        name: "a",
        values: [1]
      }),
      parameters: [Symbol("s")]
    }),
    throws: "TypeError",
    events: ["a.return"]
  }, {
    name: "join closes its iterator for a value that has no string",
    run: trace => trace.iterator({
      name: "a",
      values: [1, Symbol("s"), 2]
    }).join(),
    throws: "TypeError",
    events: ["a.next", "a.next", "a.return"]
  }, {
    name: "join wants an object as its this",
    run: () => called({
      method: Iterator.prototype.join,
      self: "abc",
      parameters: []
    }),
    throws: "TypeError"
  }, {
    name: "includes finds a value and closes its iterator",
    run: trace => trace.iterator({
      name: "a",
      values: [1, 2, 3]
    }).includes(2),
    gives: true,
    events: ["a.next", "a.next", "a.return"]
  }, {
    name: "includes finds nothing and closes nothing",
    run: trace => trace.iterator({
      name: "a",
      values: [1]
    }).includes("1"),
    gives: false,
    events: ["a.next", "a.next"]
  }, {
    name: "includes takes NaN for NaN and -0 for 0",
    run: () => [[NaN].values().includes(NaN), [0].values().includes(-0), [-0].values().includes(0)],
    gives: [true, true, true]
  }, {
    name: "includes skips the first values",
    run: () => [[1, 2, 1].values().includes(1, 1), [1, 2].values().includes(1, 1), [1].values().includes(1, Infinity)],
    gives: [true, false, false]
  }, {
    name: "includes wants a number to skip",
    run: trace => called({
      method: Iterator.prototype.includes,
      self: trace.iterator({
        name: "a",
        values: [1]
      }),
      parameters: [1, "1"]
    }),
    throws: "TypeError",
    events: ["a.return"]
  }, {
    name: "includes wants a whole number to skip",
    run: trace => trace.iterator({
      name: "a",
      values: [1]
    }).includes(1, NaN),
    throws: "TypeError",
    events: ["a.return"]
  }, {
    name: "includes does not skip fewer than none",
    run: trace => trace.iterator({
      name: "a",
      values: [1]
    }).includes(1, -Infinity),
    throws: "RangeError",
    events: ["a.return"]
  }, {
    name: "includes does not skip more than the largest safe integer",
    run: trace => trace.iterator({
      name: "a",
      values: [1]
    }).includes(1, 2 ** 53),
    throws: "RangeError",
    events: ["a.return"]
  }, {
    name: "includes lets an error of the return through once it has found the value",
    run: trace => trace.iterator({
      name: "a",
      values: [1],
      onReturn: () => 1
    }).includes(1),
    throws: "TypeError",
    events: ["a.next", "a.return"]
  }
];
