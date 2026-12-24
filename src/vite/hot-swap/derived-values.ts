/**
 * The caches a swap of the package empties (`DerivedMap`,
 * `src/runtime/derived-map.ts`): an answer the older code kept may have a form
 * the new code does not know. Known by their mark, since the class itself is
 * package code that the swap makes anew.
 */
interface DerivedValues {
  readonly isDerived: true;
  clear(): void;
}

const CACHES = Symbol.for("winui-svelte:hot-swap:derived-values");

/** Whether a value is a cache a swap makes again instead of carrying over. */
export function isDerivedValues(value: unknown): value is DerivedValues {
  return value instanceof Map && "isDerived" in value && value.isDerived === true;
}

function cachesOf() {
  const caches: unknown = Reflect.get(globalThis, CACHES);
  if (caches instanceof Set) {
    return caches;
  }

  const made = new Set();
  Reflect.set(globalThis, CACHES, made);
  return made;
}

/** Keeps a cache in mind for the next swap. */
export function noteDerivedValues(value: DerivedValues) {
  cachesOf().add(value);
}

/** Empties every cache noted. */
export function clearDerivedValues() {
  for (const cache of cachesOf()) {
    if (isDerivedValues(cache)) {
      cache.clear();
    }
  }
}
