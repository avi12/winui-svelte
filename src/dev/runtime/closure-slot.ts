// What the renderer reads of the hot swap's closures, from a `globalThis`
// slot the dev runtime fills: the renderer imports no dev module, so a build
// carries none of them, and the closures runtime and the renderer may be
// separate evaluations of this module.
const CLOSURE_SLOT_KEY = Symbol.for("winui-svelte.dev.closure-slot");
// Where a dev runtime before 0.2.1 kept the origins alone, as a WeakMap that
// cannot be redefined; a running app swapped onto this module adopts it.
const LEGACY_ORIGINS_KEY = Symbol.for("winui-svelte.dev.closure-origins");

/** The module each closure the hot swap's rewrite made was written in, and how to hear of a swap. */
export interface ClosureSlot {
  readonly origins: WeakMap<object, string>;
  readonly onSwap: (listener: (modules: readonly string[]) => void) => () => void;
}

function isClosureSlot(value: unknown): value is ClosureSlot {
  return typeof value === "object" && value !== null && "origins" in value && value.origins instanceof WeakMap;
}

/** The slot, once the dev runtime filled it; undefined in a build. */
export function closureSlot() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, CLOSURE_SLOT_KEY)?.value;
  return isClosureSlot(existing) ? existing : undefined;
}

/**
 * Fills the slot once; called by the dev runtime only.
 *
 * @param slot - The origins and the swap subscription.
 */
export function fillClosureSlot(slot: ClosureSlot) {
  const existing = closureSlot();
  if (existing !== undefined) {
    return existing;
  }

  const legacyOrigins: unknown = Object.getOwnPropertyDescriptor(globalThis, LEGACY_ORIGINS_KEY)?.value;
  const filled = legacyOrigins instanceof WeakMap ? {
    ...slot,
    origins: legacyOrigins
  } : slot;
  Object.defineProperty(globalThis, CLOSURE_SLOT_KEY, {
    value: filled,
    configurable: true
  });
  return filled;
}

/**
 * Whether two paths name the same module: the rewrite and the module runner
 * write a file's separators differently.
 *
 * @param files - The two paths.
 */
export function isSameModule({ first, second }: {
  readonly first: string;
  readonly second: string;
}) {
  return first.replaceAll("\\", "/") === second.replaceAll("\\", "/");
}
