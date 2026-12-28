/**
 * How many times the module of each forwarded function has evaluated, so that
 * code which calls a function from another module can tell that the module
 * changed though the function is the same forwarder (the hot swap keeps it).
 * Kept in a `globalThis` slot, not through `realmSlot`: the hot swap's runtime
 * imports this module, and `realmSlot` is code the swap rewrites to import
 * that runtime.
 */
const REVISIONS_KEY = Symbol.for("winui-svelte.dev.function-revisions");

function isRevisions(value: unknown): value is WeakMap<object, number> {
  return value instanceof WeakMap;
}

function revisions() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, REVISIONS_KEY)?.value;
  if (isRevisions(existing)) {
    return existing;
  }

  const created = new WeakMap<object, number>();
  Object.defineProperty(globalThis, REVISIONS_KEY, { value: created });
  return created;
}

/**
 * Notes the evaluation a forwarder now runs; called by the hot swap's runtime.
 *
 * @param options - The forwarder and the number of evaluations of its module.
 */
export function noteFunctionRevision({ forwarder, revision }: {
  readonly forwarder: object;
  readonly revision: number;
}) {
  revisions().set(forwarder, revision);
}

/**
 * The number of evaluations of the module a forwarder belongs to.
 *
 * @param forwarded - A function.
 * @returns The number, or 0 for a function the hot swap does not forward.
 */
export function functionRevision(forwarded: object) {
  return revisions().get(forwarded) ?? 0;
}
