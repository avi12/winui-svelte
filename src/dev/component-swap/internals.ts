import type { Effect, Written } from "./records.ts";
import type { ComponentContext } from "./slot.ts";

/** A Svelte source, as far as the swap reads it. */
export interface StateSource {
  readonly v: unknown;
}

/**
 * What the swap reads of one Svelte runtime, as its patched `hmr.js` hands it
 * over (`component-swap-edits.ts`). What changes while Svelte renders is a
 * getter.
 */
export interface SvelteInternals {
  /** The symbol a component carries its file under. */
  readonly fileSymbol: symbol;
  readonly push: object;
  readonly activeEffect: Effect | null;
  readonly activeReaction: object | null;
  readonly componentContext: ComponentContext | null;
  readonly devStack: Written | null;
  readonly untrack: (run: () => void) => void;
  readonly teardown: (run: () => void) => unknown;
  readonly set: (source: StateSource, value: unknown) => unknown;
  readonly source: (value: unknown) => StateSource;

  /** Whether `context.js` was read with the edit that reports a new context. */
  readonly isReportingContexts: boolean;

  /** Whether `each.js` was read with the edit that marks an item's effect with its key. */
  readonly isMarkingItems: boolean;
}

const NULLABLE = ["activeEffect", "activeReaction", "componentContext", "devStack"];
const FUNCTIONS = ["push", "untrack", "teardown", "set", "source"];
const MARKS = ["isReportingContexts", "isMarkingItems"];

/**
 * Whether the runtime handed over all the swap reads. A release of Svelte
 * that moved one of them swaps without keeping state.
 *
 * @param value - What `hmr.js` hands over.
 */
export function isSvelteInternals(value: unknown): value is SvelteInternals {
  const isObject = typeof value === "object" && value !== null;
  if (!isObject) {
    return false;
  }

  const given = new Map<string, unknown>(Object.entries(value));
  const isComplete = NULLABLE.every(name => typeof given.get(name) === "object")
    && FUNCTIONS.every(name => typeof given.get(name) === "function")
    && MARKS.every(name => given.get(name) === true);
  return isComplete && typeof given.get("fileSymbol") === "symbol";
}
