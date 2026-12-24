import { called, calledForIterator } from "#src/ecmascript/test-support/case.js";
import type { BuiltInCase } from "#src/ecmascript/test-support/case.js";

/** `Iterator.prototype.chunks` and `Iterator.prototype.windows`. */
export const groupingCases: readonly BuiltInCase[] = [
  {
    name: "chunks gives whole chunks, then what is left",
    run: () => [1, 2, 3, 4, 5].values().chunks(2).toArray(),
    gives: [[1, 2], [3, 4], [5]]
  }, {
    name: "chunks of nothing gives nothing",
    run: () => [].values().chunks(2).toArray(),
    gives: []
  }, {
    name: "chunks asks for a chunk at a time and closes what is open",
    run(trace) {
      const chunks = trace.iterator({
        name: "a",
        values: [1, 2, 3, 4]
      }).chunks(2);
      return [chunks.next(), chunks.return?.(), chunks.next()];
    },
    gives: [
      {
        value: [1, 2],
        done: false
      }, {
        value: undefined,
        done: true
      }, {
        value: undefined,
        done: true
      }
    ],
    events: ["a.next", "a.next", "a.return"]
  }, {
    name: "chunks closed before it starts closes its iterator",
    run: trace => trace.iterator({
      name: "a",
      values: [1]
    }).chunks(2).return?.(),
    gives: {
      value: undefined,
      done: true
    },
    events: ["a.return"]
  }, {
    name: "chunks closed after its last chunk closes nothing",
    run(trace) {
      const chunks = trace.iterator({
        name: "a",
        values: [1]
      }).chunks(2);
      return [chunks.next().value, chunks.return?.()];
    },
    gives: [[1], {
      value: undefined,
      done: true
    }],
    events: ["a.next", "a.next"]
  }, {
    name: "chunks lets an error of its iterator through and closes nothing",
    run: trace => trace.iterator({
      name: "a",
      values: [1],
      isBroken: true
    }).chunks(2).toArray(),
    throws: "RangeError",
    events: ["a.next", "a.next"]
  }, {
    name: "chunks lets an error of a return through",
    run: trace => trace.iterator({
      name: "a",
      values: [1],
      onReturn() {
        throw new EvalError("no");
      }
    }).chunks(1).return?.(),
    throws: "EvalError",
    events: ["a.return"]
  }, {
    name: "chunks wants a number, and closes its iterator for one it cannot take",
    run: trace => called({
      method: Iterator.prototype.chunks,
      self: trace.iterator({
        name: "a",
        values: []
      }),
      parameters: ["2"]
    }),
    throws: "TypeError",
    events: ["a.return"]
  }, {
    name: "chunks wants a whole number",
    run: trace => trace.iterator({
      name: "a",
      values: []
    }).chunks(1.5),
    throws: "TypeError",
    events: ["a.return"]
  }, {
    name: "chunks wants at least 1",
    run: trace => trace.iterator({
      name: "a",
      values: []
    }).chunks(0),
    throws: "RangeError",
    events: ["a.return"]
  }, {
    name: "chunks wants less than 2 to the 32nd",
    run: trace => trace.iterator({
      name: "a",
      values: []
    }).chunks(2 ** 32),
    throws: "RangeError",
    events: ["a.return"]
  }, {
    name: "an error of a wrong size stands over one of the return it causes",
    run: trace => trace.iterator({
      name: "a",
      values: [],
      onReturn() {
        throw new EvalError("no");
      }
    }).chunks(0),
    throws: "RangeError",
    events: ["a.return"]
  }, {
    name: "chunks wants an object as its this",
    run: () => called({
      method: Iterator.prototype.chunks,
      self: 1,
      parameters: [1]
    }),
    throws: "TypeError"
  }, {
    name: "chunks works on any object with a next, which it reads once",
    run() {
      let reads = 0;
      let count = 0;
      const source = {
        get next() {
          reads += 1;
          return () => {
            count += 1;
            return {
              value: count,
              done: count > 3
            };
          };
        }
      };
      const chunks: IteratorObject<unknown> = calledForIterator({
        method: Iterator.prototype.chunks,
        self: source,
        parameters: [2]
      });
      return [chunks.toArray(), reads];
    },
    gives: [[[1, 2], [3]], 1]
  }, {
    name: "chunks refuses a result that is no object",
    run: () => calledForIterator({
      method: Iterator.prototype.chunks,
      self: {
        next: () => 1
      },
      parameters: [2]
    }).next(),
    throws: "TypeError"
  }, {
    name: "windows slides by one",
    run: () => [1, 2, 3, 4].values().windows(3).toArray(),
    gives: [[1, 2, 3], [2, 3, 4]]
  }, {
    name: "windows gives nothing for too few values",
    run: () => [1, 2].values().windows(3).toArray(),
    gives: []
  }, {
    name: "windows gives one short window when it is allowed to",
    run: () => [1, 2].values().windows(3, "allow-partial").toArray(),
    gives: [[1, 2]]
  }, {
    name: "windows gives no short window after a full one",
    run: () => [1, 2, 3].values().windows(2, "allow-partial").toArray(),
    gives: [[1, 2], [2, 3]]
  }, {
    name: "windows of nothing gives nothing, even when a short one is allowed",
    run: () => [].values().windows(2, "allow-partial").toArray(),
    gives: []
  }, {
    name: "each window is an array of its own",
    run() {
      const [first, second] = [1, 2, 3].values().windows(2);
      first?.push(9);
      return [first, second];
    },
    gives: [[1, 2, 9], [2, 3]]
  }, {
    name: "windows wants a known word",
    run: trace => called({
      method: Iterator.prototype.windows,
      self: trace.iterator({
        name: "a",
        values: []
      }),
      parameters: [1, "partial"]
    }),
    throws: "TypeError",
    events: ["a.return"]
  }, {
    name: "windows checks its size before its word",
    run: trace => called({
      method: Iterator.prototype.windows,
      self: trace.iterator({
        name: "a",
        values: []
      }),
      parameters: [0, "partial"]
    }),
    throws: "RangeError",
    events: ["a.return"]
  }, {
    name: "windows closed midway closes its iterator",
    run(trace) {
      const windows = trace.iterator({
        name: "a",
        values: [1, 2, 3]
      }).windows(2);
      return [windows.next().value, windows.return?.()];
    },
    gives: [[1, 2], {
      value: undefined,
      done: true
    }],
    events: ["a.next", "a.next", "a.return"]
  }, {
    name: "a helper is an engine's Iterator Helper",
    run() {
      const chunks = [1].values().chunks(1);
      return [
        Object.prototype.toString.call(chunks),
        Object.getPrototypeOf(chunks) === Object.getPrototypeOf([1].values().map(value => value)),
        [...Object.getOwnPropertyNames(chunks), ...Object.getOwnPropertySymbols(chunks)],
        chunks[Symbol.iterator]() === chunks
      ];
    },
    gives: ["[object Iterator Helper]", true, [], true]
  }, {
    name: "a helper stepped from inside its own step throws",
    run() {
      const chunks: IteratorObject<unknown> = calledForIterator({
        method: Iterator.prototype.chunks,
        self: {
          next: () => chunks.next()
        },
        parameters: [1]
      });
      return chunks.next();
    },
    throws: "TypeError"
  }
];
