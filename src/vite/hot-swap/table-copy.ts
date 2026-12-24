/**
 * Tells a table from a registry. Both are containers a module makes at its top
 * level, and a swap whose initialiser changed keeps the old one's identity: a
 * registry holds what ran since (its entries win), a table holds only what the
 * code says (the new code's entries win). A container that still equals the
 * copy taken as it was made is a table, or has nothing to keep.
 */
import { isDeepStrictEqual } from "node:util";

/** A copy of a container as its initialiser made it. */
export interface TableCopy {
  readonly made: unknown;
}

/** Something inside that changes without its container showing it: an instance, a weak collection, a native object. */
class OpaqueValue extends Error {
  override readonly name = "OpaqueValue";
}

function isPlainObject(value: object) {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function copyOf({ value, path }: {
  value: unknown;
  // The containers around the value, for a loop back to one of them.
  path: readonly object[];
}) {
  const isContainer = typeof value === "object" && value !== null && !(value instanceof RegExp);
  if (!isContainer) {
    return value;
  }

  if (path.includes(value)) {
    throw new OpaqueValue();
  }

  const inner = [...path, value];
  function copy(item: unknown) {
    const made: unknown = copyOf({
      value: item,
      path: inner
    });
    return made;
  }

  if (Array.isArray(value)) {
    return value.map(copy);
  }

  if (value instanceof Map) {
    return new Map([...value].map(([key, item]) => [copy(key), copy(item)]));
  }

  if (value instanceof Set) {
    return new Set([...value].map(copy));
  }

  if (!isPlainObject(value)) {
    throw new OpaqueValue();
  }

  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copy(item)]));
}

/** The copy to compare a container with later, or null for a value that cannot be told apart. */
export function tableCopyOf(value: unknown) {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  try {
    return {
      made: copyOf({
        value,
        path: []
      })
    } satisfies TableCopy;
  } catch (error) {
    if (error instanceof OpaqueValue) {
      return null;
    }

    throw error;
  }
}

/** Whether nothing was put in, taken out or changed since `copy` was taken. */
export function isAsMade({ value, copy }: {
  value: unknown;
  copy: TableCopy | null;
}) {
  return copy !== null && isDeepStrictEqual(value, copy.made);
}

/** Gives a container the contents of another of its kind, keeping its identity. */
export function replaceContents({ old, fresh }: {
  old: object;
  fresh: object;
}) {
  const isMapPair = old instanceof Map && fresh instanceof Map;
  if (isMapPair) {
    old.clear();
    for (const [key, value] of fresh) {
      old.set(key, value);
    }

    return;
  }

  const isSetPair = old instanceof Set && fresh instanceof Set;
  if (isSetPair) {
    old.clear();
    for (const value of fresh) {
      old.add(value);
    }

    return;
  }

  const isArrayPair = Array.isArray(old) && Array.isArray(fresh);
  if (isArrayPair) {
    old.splice(0, old.length, ...fresh);
    return;
  }

  for (const key of Reflect.ownKeys(old)) {
    Reflect.deleteProperty(old, key);
  }

  Object.defineProperties(old, Object.getOwnPropertyDescriptors(fresh));
}
