import { iteratorHelper } from "./iterator-helper.ts";
import { DONE, IteratorRecord } from "./iterator-record.ts";
import type { BuiltIn, Invocation } from "#src/ecmascript/built-in.js";
import { isObject, methodOf } from "#src/ecmascript/values.js";

// The method is read when `concat` is called, and called when its turn comes
function openerOf(item: unknown) {
  if (!isObject(item)) {
    throw new TypeError("Iterator.concat takes iterable objects");
  }

  const method = methodOf({
    object: item,
    key: Symbol.iterator
  });
  if (method === undefined) {
    throw new TypeError("the value is not iterable");
  }

  return function open() {
    const iterator = method.call(item);
    if (!isObject(iterator)) {
      throw new TypeError("the iterator is not an object");
    }

    return new IteratorRecord(iterator);
  };
}

function concat({ parameters }: Invocation) {
  const waiting = parameters.map(openerOf);
  let current: IteratorRecord | undefined;
  return iteratorHelper({
    step() {
      for (current ??= waiting.shift()?.(); current !== undefined; current = waiting.shift()?.()) {
        const value = current.step();
        if (value !== DONE) {
          return value;
        }
      }

      return DONE;
    },
    close: () => current?.close()
  });
}

/** `Iterator.concat`. */
export function concatBuiltIn() {
  return {
    owner: "Iterator",
    target: Iterator,
    name: "concat",
    length: 0,
    call: concat
  } satisfies BuiltIn;
}
