import { iteratorThis, refused } from "./grouping.ts";
import { abandonIterator, DONE, IteratorRecord } from "./iterator-record.ts";
import type { BuiltIn, Invocation } from "#src/ecmascript/built-in.js";
import type { AnyObject } from "#src/ecmascript/values.js";

const DEFAULT_SEPARATOR = ",";

// ToString of the specification: a symbol has none, which `String` alone would allow
function textOf(value: unknown) {
  if (typeof value === "symbol") {
    throw new TypeError("a symbol cannot be converted to a string");
  }

  return String(value);
}

function separatorOf({ iterator, separator }: {
  readonly iterator: AnyObject;
  readonly separator: unknown;
}) {
  if (separator === undefined) {
    return DEFAULT_SEPARATOR;
  }

  try {
    return textOf(separator);
  } catch (error) {
    abandonIterator(iterator);
    throw error;
  }
}

function join({ self, parameters: [separator] }: Invocation) {
  const iterator = iteratorThis(self);
  const between = separatorOf({
    iterator,
    separator
  });
  const iterated = new IteratorRecord(iterator);
  const pieces: string[] = [];
  for (let value = iterated.step(); value !== DONE; value = iterated.step()) {
    try {
      pieces.push(value === undefined || value === null ? "" : textOf(value));
    } catch (error) {
      iterated.abandon();
      throw error;
    }
  }

  return pieces.join(between);
}

function skipCountOf({ iterator, skippedElements }: {
  readonly iterator: AnyObject;
  readonly skippedElements: unknown;
}) {
  if (skippedElements === undefined) {
    return 0;
  }

  const isCount = typeof skippedElements === "number" && (Number.isInteger(skippedElements) || Math.abs(skippedElements) === Infinity);
  if (!isCount) {
    throw refused({
      iterator,
      error: new TypeError("skippedElements must be a whole number or Infinity")
    });
  }

  const isUnsafe = Number.isFinite(skippedElements) && skippedElements > Number.MAX_SAFE_INTEGER;
  const isOutOfRange = skippedElements < 0 || isUnsafe;
  if (isOutOfRange) {
    throw refused({
      iterator,
      error: new RangeError("skippedElements must not be negative, nor over the largest safe integer")
    });
  }

  return skippedElements;
}

function includes({ self, parameters: [searchElement, skippedElements] }: Invocation) {
  const iterator = iteratorThis(self);
  let toSkip = skipCountOf({
    iterator,
    skippedElements
  });
  const iterated = new IteratorRecord(iterator);
  for (let value = iterated.step(); value !== DONE; value = iterated.step()) {
    if (toSkip > 0) {
      toSkip -= 1;
      continue;
    }

    // SameValueZero: NaN is NaN, and -0 is 0
    const isFound = value === searchElement || Object.is(value, searchElement);
    if (isFound) {
      iterated.close();
      return true;
    }
  }

  return false;
}

/** `Iterator.prototype.join` and `Iterator.prototype.includes`. */
export function consumingBuiltIns() {
  const target = Iterator.prototype;
  const owner = "Iterator.prototype";
  return [
    {
      owner,
      target,
      name: "join",
      length: 1,
      call: join
    }, {
      owner,
      target,
      name: "includes",
      length: 1,
      call: includes
    }
  ] satisfies BuiltIn[];
}
