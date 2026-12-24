import { isAsMade, replaceContents } from "./table-copy.ts";
import type { TableCopy } from "./table-copy.ts";

/** The ways a kept value is carried over when its initialiser changed. */
export const MigrationKind = {
  MERGED: "merged into the kept object",
  REPLACED: "the kept object took the new contents",
  WEAK: "kept as it was (a weak collection cannot be enumerated)",
  REINITIALISED: "state re-initialised"
} as const;

/** One way a kept value was carried over. */
type MigrationKind = typeof MigrationKind[keyof typeof MigrationKind];

/** What to hand the module, and the work that carries the old contents over once the swap commits. */
interface Migration {
  readonly value: unknown;
  readonly kind: MigrationKind;
  readonly apply: () => void;
}

function doNothing() {
  // A kept value that needs no carrying over has nothing to apply.
}
const PLAIN_TAG = "[object Object]";

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function tagOf(value: object) {
  return Object.prototype.toString.call(value);
}

function isPlain(value: object) {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function reinitialised(fresh: unknown) {
  return {
    value: fresh,
    kind: MigrationKind.REINITIALISED,
    apply: doNothing
  };
}

function ownKeysOf(value: object) {
  return [...Object.getOwnPropertyNames(value), ...Object.getOwnPropertySymbols(value)];
}

function merged({ kept, apply }: {
  kept: unknown;
  apply: () => void;
}) {
  return {
    value: kept,
    kind: MigrationKind.MERGED,
    apply
  };
}

// The new initialiser's entries are the defaults; what the old object holds wins.
function mergeMap({ old, fresh }: {
  old: Map<unknown, unknown>;
  fresh: Map<unknown, unknown>;
}) {
  const entries = [...old];
  old.clear();
  for (const [key, value] of fresh) {
    old.set(key, value);
  }

  for (const [key, value] of entries) {
    old.set(key, value);
  }
}

function mergeSet({ old, fresh }: {
  old: Set<unknown>;
  fresh: Set<unknown>;
}) {
  const entries = [...old];
  old.clear();
  for (const value of [...fresh, ...entries]) {
    old.add(value);
  }
}

// An array the old code filled keeps its items; an empty one takes the new seed.
function mergeArray({ old, fresh }: {
  old: unknown[];
  fresh: unknown[];
}) {
  if (old.length === 0) {
    old.push(...fresh);
  }
}

// A name the old object lacks takes the new default; a function is code, so the new one replaces the old.
function mergeFields({ old, fresh }: {
  old: object;
  fresh: object;
}) {
  for (const key of ownKeysOf(fresh)) {
    const descriptor = Object.getOwnPropertyDescriptor(fresh, key);
    const isCode = typeof descriptor?.value === "function";
    const isMissing = !Object.prototype.hasOwnProperty.call(old, key);
    const isTaken = isMissing || isCode;
    if (descriptor !== undefined && isTaken) {
      Object.defineProperty(old, key, descriptor);
    }
  }
}

function mergeInstance({ old, fresh }: {
  old: object;
  fresh: object;
}) {
  const prototype = Object.getPrototypeOf(fresh);
  if (Object.getPrototypeOf(old) !== prototype) {
    Object.setPrototypeOf(old, prototype);
  }

  mergeFields({
    old,
    fresh
  });
}

/**
 * Decides what a kept top-level value becomes when its initialiser changed:
 * the old object keeps its identity and its contents, the new initialiser
 * supplying what the old lacks; when identity cannot be kept (a primitive, a
 * changed type, a frozen object) the new value is used. A table nothing changed
 * since it was made takes the new contents whole. Nothing is touched until
 * `apply` runs.
 * @param options The value the previous evaluation kept, the one the new initialiser made, and the old one's copy as it was made.
 */
export function migrateKept({ old, fresh, copy = null }: {
  old: unknown;
  fresh: unknown;
  copy?: TableCopy | null;
}) {
  const isSameShape = isObject(old) && isObject(fresh) && tagOf(old) === tagOf(fresh);
  const isUnchanged = old === fresh;
  const isTaken = !isSameShape || isUnchanged || Object.isFrozen(old);
  if (isTaken) {
    return reinitialised(fresh);
  }

  const isTable = isAsMade({
    value: old,
    copy
  });
  if (isTable) {
    return {
      value: old,
      kind: MigrationKind.REPLACED,
      apply: () => replaceContents({
        old,
        fresh
      })
    } satisfies Migration;
  }

  const isWeak = old instanceof WeakMap || old instanceof WeakSet;
  if (isWeak) {
    return {
      value: old,
      kind: MigrationKind.WEAK,
      apply: doNothing
    } satisfies Migration;
  }

  const isMapPair = old instanceof Map && fresh instanceof Map;
  if (isMapPair) {
    return merged({
      kept: old,
      apply: () => mergeMap({
        old,
        fresh
      })
    });
  }

  const isSetPair = old instanceof Set && fresh instanceof Set;
  if (isSetPair) {
    return merged({
      kept: old,
      apply: () => mergeSet({
        old,
        fresh
      })
    });
  }

  const isArrayPair = Array.isArray(old) && Array.isArray(fresh);
  if (isArrayPair) {
    return merged({
      kept: old,
      apply: () => mergeArray({
        old,
        fresh
      })
    });
  }

  const isObjectLike = tagOf(old) === PLAIN_TAG;
  if (!isObjectLike) {
    return reinitialised(fresh);
  }

  const isPlainPair = isPlain(old) && isPlain(fresh);
  return merged({
    kept: old,
    apply: () => isPlainPair ? mergeFields({
      old,
      fresh
    }) : mergeInstance({
      old,
      fresh
    })
  });
}

const CLASS_OWN_KEYS = new Set<string | symbol>(["length", "name", "prototype", "caller", "arguments"]);

/**
 * Carries the static state of the class `previous` into `next`: a static data
 * property the old class had keeps its value, unless both hold a function (a
 * method is code, and the new one stands); new defaults stay for the rest.
 * @param options The class that ran before and the one that replaces it.
 */
export function carryStatics({ previous, next }: {
  previous: object;
  next: object;
}) {
  for (const key of ownKeysOf(previous)) {
    const descriptor = Object.getOwnPropertyDescriptor(previous, key);
    const isData = descriptor !== undefined && "value" in descriptor;
    const isCarried = isData && !CLASS_OWN_KEYS.has(key);
    if (!isCarried) {
      continue;
    }

    const isNextCode = typeof Object.getOwnPropertyDescriptor(next, key)?.value === "function";
    const isCode = typeof descriptor.value === "function" && isNextCode;
    if (!isCode) {
      Object.defineProperty(next, key, descriptor);
    }
  }
}
