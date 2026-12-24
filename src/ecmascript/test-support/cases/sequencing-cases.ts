import { calledForIterator } from "#src/ecmascript/test-support/case.js";
import type { BuiltInCase, Trace } from "#src/ecmascript/test-support/case.js";

function call({ name, parameters }: {
  name: "concat" | "zip" | "zipKeyed";
  parameters: readonly unknown[];
}) {
  const result: IteratorObject<unknown> = calledForIterator({
    method: Iterator[name],
    self: undefined,
    parameters
  });
  return result;
}

function sources({ trace, isBroken = false, lengths }: {
  trace: Trace;
  isBroken?: boolean;
  lengths: readonly number[];
}) {
  return lengths.map((length, i) => trace.iterator({
    name: "abc".charAt(i),
    values: Array.from({ length }, (_, value) => value),
    isBroken
  }));
}

const CLOSED = {
  value: undefined,
  done: true
};

/** `Iterator.concat`, `Iterator.zip` and `Iterator.zipKeyed`. */
export const sequencingCases: readonly BuiltInCase[] = [
  {
    name: "concat gives each iterable in turn",
    run: () => Iterator.concat([1, 2], new Set(["a"]), []).toArray(),
    gives: [1, 2, "a"]
  }, {
    name: "concat of nothing is empty",
    run: () => Iterator.concat().next(),
    gives: CLOSED
  }, {
    name: "concat refuses a string, an iterator with no Symbol.iterator, and a method that is no function",
    run: () => ["ab", { next() {} }, { [Symbol.iterator]: 1 }].map(value => {
      try {
        return call({
          name: "concat",
          parameters: [value]
        });
      } catch (error) {
        return error instanceof TypeError;
      }
    }),
    gives: [true, true, true]
  }, {
    name: "concat opens an iterable when its turn comes",
    run() {
      const opened: string[] = [];
      function iterable(name: string) {
        return {
          * [Symbol.iterator]() {
            opened.push(name);
            yield name;
          }
        };
      }
      const joined = Iterator.concat(iterable("a"), iterable("b"));
      return [[...opened], joined.next().value, [...opened], joined.next().value, [...opened]];
    },
    gives: [[], "a", ["a"], "b", ["a", "b"]]
  }, {
    name: "concat closes the iterable it is in",
    run(trace) {
      const [first, second] = sources({
        trace,
        lengths: [1, 2]
      });
      const joined = call({
        name: "concat",
        parameters: [first, second]
      });
      joined.next();
      joined.next();
      return [joined.return?.(), joined.next()];
    },
    gives: [CLOSED, CLOSED],
    events: ["a.next", "a.next", "b.next", "b.return"]
  }, {
    name: "concat closed before it starts closes nothing",
    run(trace) {
      const joined = call({
        name: "concat",
        parameters: sources({
          trace,
          lengths: [1]
        })
      });
      return [joined.return?.(), joined.next()];
    },
    gives: [CLOSED, CLOSED]
  }, {
    name: "zip ends with the shortest, and closes the others from the last",
    run: trace => Iterator.zip(
      sources({
      trace,
      lengths: [2, 1, 2]
    })
    ).toArray(),
    gives: [[0, 0, 0]],
    events: ["a.next", "b.next", "c.next", "a.next", "b.next", "c.return", "a.return"]
  }, {
    name: "zip of nothing is empty",
    run: () => Iterator.zip([]).toArray(),
    gives: []
  }, {
    name: "zip takes any iterable of iterables",
    run: () => Iterator.zip(new Set([[1, 2], new Set(["a", "b"])])).toArray(),
    gives: [[1, "a"], [2, "b"]]
  }, {
    name: "zip pads to the longest",
    run: () => Iterator.zip([[1], [2, 3, 4]], {
      mode: "longest",
      padding: ["x"]
    }).toArray(),
    gives: [[1, 2], ["x", 3], ["x", 4]]
  }, {
    name: "zip pads with undefined when no padding is given",
    run: () => Iterator.zip([[1, 2], [3]], { mode: "longest" }).toArray(),
    gives: [[1, 3], [2, undefined]]
  }, {
    name: "zip reads as many paddings as it needs, then closes them",
    run: trace => Iterator.zip([[1], [2]], {
      mode: "longest",
      padding: trace.iterator({
        name: "p",
        values: [1, 2, 3]
      })
    }).toArray(),
    gives: [[1, 2]],
    events: ["p.next", "p.next", "p.return"]
  }, {
    name: "zip that is strict gives every value of equal lengths",
    run: () => Iterator.zip([[1, 2], [3, 4]], { mode: "strict" }).toArray(),
    gives: [[1, 3], [2, 4]]
  }, {
    name: "zip that is strict throws when the first is longer, and closes the rest",
    run: trace => Iterator.zip(
      sources({
      trace,
      lengths: [1, 0, 1]
    }), { mode: "strict" }
    ).next(),
    throws: "TypeError",
    events: ["a.next", "b.next", "c.return", "a.return"]
  }, {
    name: "zip that is strict throws when the first is shorter, and closes the rest",
    run: trace => Iterator.zip(
      sources({
      trace,
      lengths: [0, 0, 1]
    }), { mode: "strict" }
    ).next(),
    throws: "TypeError",
    events: ["a.next", "b.next", "c.next", "c.return"]
  }, {
    name: "zip closes the others when one breaks",
    run: trace => Iterator.zip(
      sources({
      trace,
      lengths: [1, 1],
      isBroken: true
    })
    ).toArray(),
    throws: "RangeError",
    events: ["a.next", "b.next", "a.next", "b.return"]
  }, {
    name: "zip closed midway closes all from the last",
    run(trace) {
      const zipped = Iterator.zip(
        sources({
        trace,
        lengths: [2, 2]
      })
      );
      zipped.next();
      return zipped.return?.();
    },
    gives: CLOSED,
    events: ["a.next", "b.next", "b.return", "a.return"]
  }, {
    name: "zip closed before it starts closes all from the last",
    run: trace => Iterator.zip(
      sources({
      trace,
      lengths: [2, 2]
    })
    ).return?.(),
    gives: CLOSED,
    events: ["b.return", "a.return"]
  }, {
    name: "zip gives the first error of its closing and still closes the rest",
    run(trace) {
      function failing(name: string) {
        return trace.iterator({
          name,
          values: [1],
          onReturn() {
            throw name === "b" ? new EvalError("b") : new RangeError("a");
          }
        });
      }
      return Iterator.zip([failing("a"), failing("b")]).return?.();
    },
    throws: "EvalError",
    events: ["b.return", "a.return"]
  }, {
    name: "zip closes what it opened when a source is no iterable",
    run: trace => call({
      name: "zip",
      parameters: [[trace.iterator({
        name: "a",
        values: []
      }), "text"]]
    }),
    throws: "TypeError",
    events: ["a.return"]
  }, {
    name: "zip closes the list of sources too when one is no iterable",
    run: trace => call({
      name: "zip",
      parameters: [trace.iterator({
        name: "list",
        values: [trace.iterator({
          name: "a",
          values: []
        }), 1]
      })]
    }),
    throws: "TypeError",
    events: ["list.next", "list.next", "a.return", "list.return"]
  }, {
    name: "zip wants an object, options that are one, a known mode and a padding that is one",
    run: () => [["ab"], [[], 1], [[], { mode: "short" }], [[], {
      mode: "longest",
      padding: 1
    }]].map(parameters => {
      try {
        return call({
          name: "zip",
          parameters
        });
      } catch (error) {
        return error instanceof TypeError;
      }
    }),
    gives: [true, true, true, true]
  }, {
    name: "zip reads its padding only for the longest",
    run() {
      const read: string[] = [];
      function options(mode: string) {
        return {
          get mode() {
            read.push("mode");
            return mode;
          },
          get padding() {
            read.push("padding");
            return [];
          }
        };
      }
      call({
        name: "zip",
        parameters: [[], options("shortest")]
      });
      call({
        name: "zip",
        parameters: [[], options("longest")]
      });
      return read;
    },
    gives: ["mode", "mode", "padding"]
  }, {
    name: "zipKeyed gives objects without a prototype, in the order of the keys",
    run() {
      const rows = Iterator.zipKeyed({
        name: ["a", "b"],
        age: [1, 2],
        skipped: undefined
      }).toArray();
      return [rows.map(row => Object.entries(row)), rows.map(row => Object.getPrototypeOf(row))];
    },
    gives: [[[["name", "a"], ["age", 1]], [["name", "b"], ["age", 2]]], [null, null]]
  }, {
    name: "zipKeyed pads by key",
    run: () => Iterator.zipKeyed({
      a: [1],
      b: [2, 3]
    }, {
      mode: "longest",
      padding: {
         a: "x" 
      }
    }).toArray().map(row => ({ ...row })),
    gives: [{
      a: 1,
      b: 2
    }, {
      a: "x",
      b: 3
    }]
  }, {
    name: "zipKeyed takes symbols and leaves out what is not enumerable or inherited",
    run() {
      const key = Symbol("key");
      const input = Object.create({ inherited: [1] }, {
        hidden: {
           value: [1] 
        },
        [key]: {
          value: [2],
          enumerable: true
        }
      });
      return call({
        name: "zipKeyed",
        parameters: [input]
      }).toArray().map(row => [...Object.getOwnPropertyNames(row), ...Object.getOwnPropertySymbols(row).map(String)]);
    },
    gives: [["Symbol(key)"]]
  }, {
    name: "zipKeyed closes what it opened when a getter throws",
    run: trace => call({
      name: "zipKeyed",
      parameters: [{
        a: trace.iterator({
          name: "a",
          values: []
        }),
        get b() {
          throw new RangeError("b");
        }
      }]
    }),
    throws: "RangeError",
    events: ["a.return"]
  }
];
