import { AsyncLocalStorage } from "node:async_hooks";

// In a `globalThis` slot, which the package's copies in a realm share
const PINS_KEY = Symbol.for("winui-svelte:hot-swap:pins");

function isPins(value: unknown): value is AsyncLocalStorage<boolean> {
  return value instanceof AsyncLocalStorage;
}

function pins() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, PINS_KEY)?.value;
  if (isPins(existing)) {
    return existing;
  }

  const created = new AsyncLocalStorage<boolean>();
  Object.defineProperty(globalThis, PINS_KEY, { value: created });
  return created;
}

/**
 * Whether the code that runs now is part of a stop (`withPinnedClosures`): the closures it calls are given no
 * variable a save added, since only the new start would have filled it.
 */
export function isClosuresPinned() {
  return pins().getStore() === true;
}

/**
 * Runs `task` with the closures it calls on code that reads only the variables they have. What else runs
 * meanwhile is not part of the task, however long it takes.
 *
 * @param task - What runs pinned.
 * @returns What `task` returns.
 */
export function withPinnedClosures<TResult>(task: () => TResult) {
  return pins().run(true, task);
}
