/** One `kept` value. */
interface KeptRecord {
  readonly value: unknown;
}

/** What a hot swap leaves behind that the next swap, and the swap report, read. */
interface DevRegistry {
  readonly kept: Map<string, KeptRecord>;

  /** The entries of workers that ended because their source changed, since the last swap report. */
  readonly staleWorkers: Set<string>;
}

const REGISTRY_KEY = Symbol.for("winui-svelte.dev.registry");

function isRegistry(value: unknown): value is DevRegistry {
  return typeof value === "object" && value !== null && "kept" in value && value.kept instanceof Map && "staleWorkers" in value;
}

/**
 * The dev registry of this realm. It lives in a `globalThis` slot, so a module
 * the dev server evaluated again, a second copy of this package and the
 * runner all reach the one registry.
 *
 * @returns The registry; created on first use.
 */
export function devRegistry() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, REGISTRY_KEY)?.value;
  if (isRegistry(existing)) {
    return existing;
  }

  const created: DevRegistry = {
    kept: new Map(),
    staleWorkers: new Set()
  };
  Object.defineProperty(globalThis, REGISTRY_KEY, { value: created });
  return created;
}
