/**
 * The class a hot swap runtime serves its swaps with, kept usable while the
 * runtime itself is swapped. A rebuild of the package evaluates the runtime
 * again, and a module in an import loop with it can call in before its class
 * is initialised: that call gets the class of the evaluation that is live,
 * and the new one takes over every later swap once it has evaluated in full.
 * The live class sits in a `globalThis` slot of its own, not `realmSlot`,
 * which is package code that the swap rewrites to import the runtime.
 *
 * @returns The class to construct.
 */
export function liveClass<TClass>({ key, own, isClass }: {
  /** A `Symbol.for` key naming the runtime's slot. */
  readonly key: symbol;
  /** Reads the evaluation's own class, which throws until it is initialised. */
  readonly own: () => TClass;
  /** Whether the slot holds an earlier evaluation of the class. */
  readonly isClass: (value: unknown) => value is TClass;
}) {
  let current: TClass;
  try {
    current = own();
  } catch (error) {
    const live: unknown = Object.getOwnPropertyDescriptor(globalThis, key)?.value;
    const isUninitialised = error instanceof ReferenceError && isClass(live);
    if (!isUninitialised) {
      throw error;
    }

    return live;
  }

  Object.defineProperty(globalThis, key, {
    value: current,
    configurable: true,
    writable: true
  });
  return current;
}
