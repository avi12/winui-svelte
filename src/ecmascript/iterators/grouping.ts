import { iteratorHelper } from "./iterator-helper.ts";
import { abandonIterator, DONE, IteratorRecord } from "./iterator-record.ts";
import type { BuiltIn, Invocation } from "#src/ecmascript/built-in.js";
import { isObject } from "#src/ecmascript/values.js";
import type { AnyObject } from "#src/ecmascript/values.js";

const LARGEST_SIZE = 4_294_967_295;
const Undersized = {
  ONLY_FULL: "only-full",
  ALLOW_PARTIAL: "allow-partial"
} as const;

/** The `this` of an iterator method; anything but an object is a TypeError. */
export function iteratorThis(self: unknown) {
  if (!isObject(self)) {
    throw new TypeError("the method was not called on an iterator");
  }

  return self;
}

/** Closes the iterator a method was called on with a wrong argument, and gives the error to throw. */
export function refused<TError extends Error>({ iterator, error }: {
  readonly iterator: AnyObject;
  readonly error: TError;
}) {
  abandonIterator(iterator);
  return error;
}

function sizeOf({ iterator, size, name }: {
  readonly iterator: AnyObject;
  readonly size: unknown;
  readonly name: string;
}) {
  const isWhole = typeof size === "number" && Number.isInteger(size);
  if (!isWhole) {
    throw refused({
      iterator,
      error: new TypeError(`${name} must be a whole number`)
    });
  }

  const isInRange = size >= 1 && size <= LARGEST_SIZE;
  if (!isInRange) {
    throw refused({
      iterator,
      error: new RangeError(`${name} must be from 1 to ${LARGEST_SIZE}`)
    });
  }

  return size;
}

function chunks({ self, parameters: [chunkSize] }: Invocation) {
  const iterator = iteratorThis(self);
  const size = sizeOf({
    iterator,
    size: chunkSize,
    name: "chunkSize"
  });
  const iterated = new IteratorRecord(iterator);
  return iteratorHelper({
    step() {
      const chunk: unknown[] = [];
      while (chunk.length < size) {
        const value = iterated.step();
        if (value === DONE) {
          return chunk.length > 0 ? chunk : DONE;
        }

        chunk.push(value);
      }

      return chunk;
    },
    close: () => iterated.close()
  });
}

function windows({ self, parameters: [windowSize, undersized = Undersized.ONLY_FULL] }: Invocation) {
  const iterator = iteratorThis(self);
  const size = sizeOf({
    iterator,
    size: windowSize,
    name: "windowSize"
  });
  const isKnown = Object.values(Undersized).some(word => word === undersized);
  if (!isKnown) {
    throw refused({
      iterator,
      error: new TypeError(`undersized must be ${Object.values(Undersized).join(" or ")}`)
    });
  }

  const iterated = new IteratorRecord(iterator);
  const held: unknown[] = [];
  return iteratorHelper({
    step() {
      for (let value = iterated.step(); value !== DONE; value = iterated.step()) {
        const isFull = held.length === size;
        if (isFull) {
          held.shift();
        }

        held.push(value);
        const isFilled = held.length === size;
        if (isFilled) {
          return [...held];
        }
      }

      const last = held.splice(0);
      const isPartial = undersized === Undersized.ALLOW_PARTIAL && last.length > 0 && last.length < size;
      return isPartial ? last : DONE;
    },
    close: () => iterated.close()
  });
}

/** `Iterator.prototype.chunks` and `Iterator.prototype.windows`. */
export function groupingBuiltIns() {
  const target = Iterator.prototype;
  const owner = "Iterator.prototype";
  return [
    {
      owner,
      target,
      name: "chunks",
      length: 1,
      call: chunks
    }, {
      owner,
      target,
      name: "windows",
      length: 1,
      call: windows
    }
  ] satisfies BuiltIn[];
}
