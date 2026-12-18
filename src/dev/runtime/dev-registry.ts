import type { DevSwapReport, DevSwapRollback, DevUnswappable } from "./swap-report.ts";

/** One `kept` value. */
interface KeptRecord {
  readonly value: unknown;
}

/** What a swap did to one kept object. */
export interface KeptOutcome {
  readonly name: string;

  /** Whether the kept object failed its guard and was made again; it was reused otherwise. */
  readonly isRecreated: boolean;

  /** How a swap carried the value over when its initialiser changed (`noteMigrated`); absent for a plain reuse. */
  readonly how?: string;
}

/** What a hot swap leaves behind that the next swap, and the swap report, read. */
interface DevRegistry {
  readonly kept: Map<string, KeptRecord>;

  /** What `kept` did since the last swap report. */
  readonly keptOutcomes: KeptOutcome[];

  /** Sites a swap could not take, noted since the last swap report. */
  readonly unswappable: DevUnswappable[];
  readonly commitListeners: Set<(report: DevSwapReport) => void>;
  readonly rollbackListeners: Set<(rollback: DevSwapRollback) => void>;
}

// Not through realmSlot: that module is package code, which the hot swap
// rewrites to import its runtime, and the runtime imports this module, so the
// import would be a cycle that reaches the runtime before it is initialised.
const REGISTRY_KEY = Symbol.for("winui-svelte.dev.registry");

function isRegistry(value: unknown): value is DevRegistry {
  return typeof value === "object" && value !== null && "kept" in value && value.kept instanceof Map && "commitListeners" in value;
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
    keptOutcomes: [],
    unswappable: [],
    commitListeners: new Set(),
    rollbackListeners: new Set()
  };
  Object.defineProperty(globalThis, REGISTRY_KEY, { value: created });
  return created;
}
