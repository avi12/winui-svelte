import { isCallable, isObject, methodOf } from "#src/ecmascript/values.js";
import type { AnyObject } from "#src/ecmascript/values.js";

/** What a step gives when the iterator has no more. */
export const DONE = Symbol("done");

const RETURN = "return";

/**
 * An iterator in use, as the specification's Iterator Record: its `next` is
 * read once, and one that has finished or thrown is never closed.
 */
export class IteratorRecord {
  private isDone = false;
  private readonly iterator: AnyObject;
  private readonly next: unknown;

  constructor(iterator: AnyObject) {
    this.iterator = iterator;
    this.next = iterator["next"];
  }

  /** The next value, or `DONE`. */
  step() {
    if (this.isDone) {
      return DONE;
    }

    // Whatever throws below leaves the iterator done; a value makes it live again
    this.isDone = true;

    if (!isCallable(this.next)) {
      throw new TypeError("the iterator has no next method");
    }

    const result = this.next.call(this.iterator);
    if (!isObject(result)) {
      throw new TypeError("the iterator's result is not an object");
    }

    const hasEnded = Boolean(
      result["done"]
    );
    if (hasEnded) {
      return DONE;
    }

    const value = result["value"];
    this.isDone = false;
    return value;
  }

  /** Closes it because its values are not needed any more: an error of its `return` is thrown. */
  close() {
    if (this.isDone) {
      return;
    }

    this.isDone = true;
    closeIterator(this.iterator);
  }

  /** Closes it because something else threw, which is the error that stands. */
  abandon() {
    if (!this.isDone) {
      this.isDone = true;
      abandonIterator(this.iterator);
    }
  }
}

function closeIterator(iterator: AnyObject) {
  const method = methodOf({
    object: iterator,
    key: RETURN
  });
  if (method === undefined) {
    return;
  }

  const result = method.call(iterator);
  if (!isObject(result)) {
    throw new TypeError("the result of the iterator's return is not an object");
  }
}

/** Closes an iterator that was never stepped, because of an error that stands whatever its `return` does. */
export function abandonIterator(iterator: AnyObject) {
  try {
    closeIterator(iterator);
  } catch {
    // The error that made it close is the one that is thrown
  }
}

/** Closes several, the last first, because of an error that stands. */
export function abandonAll(records: readonly IteratorRecord[]) {
  for (const record of records.toReversed()) {
    record.abandon();
  }
}

/** Closes several, the last first; the first error of a `return` stands, and the rest are still closed. */
export function closeAll(records: readonly IteratorRecord[]) {
  for (const [i, record] of records.toReversed().entries()) {
    try {
      record.close();
    } catch (error) {
      abandonAll(records.slice(0, records.length - i - 1));
      throw error;
    }
  }
}

/** The iterator of an iterable; a value that is none is a TypeError. */
export function iteratorOf(iterable: unknown) {
  if (iterable === undefined || iterable === null) {
    throw new TypeError(`${String(iterable)} is not iterable`);
  }

  // A primitive's own prototype is looked up, as a string is iterable
  const method = methodOf({
    object: Object(iterable),
    key: Symbol.iterator
  });
  const iterator = method === undefined ? undefined : method.call(iterable);
  if (!isObject(iterator)) {
    throw new TypeError("the value is not iterable");
  }

  return new IteratorRecord(iterator);
}

/** The iterator of an object that is an iterable or an iterator itself. */
export function iteratorOrSelf(value: unknown) {
  if (!isObject(value)) {
    throw new TypeError("the value is not an object");
  }

  const method = methodOf({
    object: value,
    key: Symbol.iterator
  });
  const iterator = method === undefined ? value : method.call(value);
  if (!isObject(iterator)) {
    throw new TypeError("the iterator is not an object");
  }

  return new IteratorRecord(iterator);
}
