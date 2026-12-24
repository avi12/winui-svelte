import { called } from "#src/ecmascript/test-support/case.js";
import type { BuiltInCase } from "#src/ecmascript/test-support/case.js";

function errorsOf(calls: readonly (() => unknown)[]) {
  return calls.map(call => {
    try {
      return call();
    } catch (error) {
      return error instanceof Error ? error.name : error;
    }
  });
}

/** `getOrInsert` and `getOrInsertComputed`. */
export const collectionCases: readonly BuiltInCase[] = [
  {
    name: "getOrInsert gives what is there and puts in what is not",
    run() {
      const map = new Map([["a", 1]]);
      return [map.getOrInsert("a", 2), map.getOrInsert("b", 3), [...map]];
    },
    gives: [1, 3, [["a", 1], ["b", 3]]]
  }, {
    name: "getOrInsert leaves a value of undefined as it is",
    run: () => new Map<string, unknown>([["a", undefined]]).getOrInsert("a", 1),
    gives: undefined
  }, {
    name: "getOrInsert keeps -0 as 0 and finds NaN",
    run() {
      const map = new Map([[NaN, "nan"]]);
      map.getOrInsert(-0, "zero");
      return [map.getOrInsert(NaN, "other"), Object.is([...map.keys()][1], 0)];
    },
    gives: ["nan", true]
  }, {
    name: "getOrInsertComputed calls back only for a key that is missing, with the key alone",
    run() {
      const calls: unknown[] = [];
      const map = new Map([["a", 1]]);
      function compute(...parameters: unknown[]) {
        calls.push(parameters);
        return 2;
      }
      return [map.getOrInsertComputed("a", compute), map.getOrInsertComputed("b", compute), calls];
    },
    gives: [1, 2, [["b"]]]
  }, {
    name: "getOrInsertComputed gives the callback no this",
    run: () => new Map<string, unknown>().getOrInsertComputed("a", function receiver(this: unknown) {
      return this;
    }),
    gives: undefined
  }, {
    name: "getOrInsertComputed gives the callback 0 for -0",
    run() {
      let isZero = false;
      new Map<number, number>().getOrInsertComputed(-0, key => {
        isZero = Object.is(key, 0);
        return key;
      });
      return isZero;
    },
    gives: true
  }, {
    name: "what the callback puts in itself is replaced by what it returns",
    run() {
      const map = new Map<string, number>();
      const value = map.getOrInsertComputed("a", key => {
        map.set(key, 1);
        map.set("b", 2);
        return 3;
      });
      return [value, [...map]];
    },
    gives: [3, [["a", 3], ["b", 2]]]
  }, {
    name: "a callback that throws puts nothing in",
    run() {
      const map = new Map<string, number>();
      const [error] = errorsOf([() => map.getOrInsertComputed("a", () => {
        throw new RangeError("no");
      })]);
      return [error, map.size];
    },
    gives: ["RangeError", 0]
  }, {
    name: "a map's method refuses another this, and a callback that is no function even for a key it has",
    run: () => errorsOf([
      () => called({
        method: Map.prototype.getOrInsert,
        self: new WeakMap(),
        parameters: [{}, 1]
      }),
      () => called({
        method: Map.prototype.getOrInsertComputed,
        self: {},
        parameters: ["a", () => 1]
      }),
      () => called({
        method: Map.prototype.getOrInsertComputed,
        self: new Map([["a", 1]]),
        parameters: ["a", 1]
      })
    ]),
    gives: ["TypeError", "TypeError", "TypeError"]
  }, {
    name: "a WeakMap does the same",
    run() {
      const key = {};
      const map = new WeakMap([[key, 1]]);
      const other = Symbol("other");
      return [map.getOrInsert(key, 2), map.getOrInsert(other, 3), map.get(other), map.getOrInsertComputed(key, () => 4), map.getOrInsertComputed([], () => 5)];
    },
    gives: [1, 3, 3, 1, 5]
  }, {
    name: "a WeakMap refuses a key it cannot hold before it calls back",
    run() {
      let count = 0;
      const map = new WeakMap();
      function compute() {
        count += 1;
        return 1;
      }
      const errors = errorsOf([
        () => called({
          method: WeakMap.prototype.getOrInsert,
          self: map,
          parameters: ["a", 1]
        }),
        () => called({
          method: WeakMap.prototype.getOrInsertComputed,
          self: map,
          parameters: ["a", compute]
        }),
        () => called({
          method: WeakMap.prototype.getOrInsertComputed,
          self: map,
          parameters: [Symbol.for("a"), compute]
        }),
        () => called({
          method: WeakMap.prototype.getOrInsertComputed,
          self: map,
          parameters: [{}, 1]
        }),
        () => called({
          method: WeakMap.prototype.getOrInsert,
          self: new Map(),
          parameters: [{}, 1]
        })
      ]);
      return [errors, count];
    },
    gives: [["TypeError", "TypeError", "TypeError", "TypeError", "TypeError"], 0]
  }
];
