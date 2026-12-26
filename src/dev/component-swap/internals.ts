import type { Effect, Written } from "./records.ts";
import type { ComponentContext } from "./slot.ts";

/** A Svelte source, as far as the swap reads it. */
export interface StateSource {
  readonly v: unknown;
}

/** A Svelte derived, whose `equals` says whether what it computed again is what it had. */
export interface DerivedSource extends StateSource {
  equals: (value: unknown) => boolean;
}

/** A node of the tree Svelte renders into, as far as moving a component goes. */
export interface RenderedNode {
  readonly nextSibling: RenderedNode | null;
  readonly before: (node: RenderedNode) => void;
  readonly remove: () => void;
}

/** The bits of an effect's `f` the swap reads, as Svelte's `constants.js` names them. */
export interface EffectFlags {
  readonly BLOCK_EFFECT: number;
  readonly BRANCH_EFFECT: number;
  readonly RENDER_EFFECT: number;
  readonly CLEAN: number;
  readonly INERT: number;
  readonly DESTROYED: number;
}

/** An effect that moves under a new version of the template around it. */
interface RewrittenEffect {
  readonly effect: Effect;
  readonly parent: Effect;
  readonly written: Written | null | undefined;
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

  /** Whether what runs now is not to depend on what it reads. */
  readonly isUntracking: boolean;
  readonly componentContext: ComponentContext | null;
  readonly devStack: Written | null;
  readonly untrack: <Made>(run: () => Made) => Made;
  readonly teardown: (run: () => void) => unknown;
  readonly set: (source: StateSource, value: unknown) => unknown;

  /** As `set`, for the flush that is under way instead of the one after it. */
  readonly setNow: (source: StateSource, value: unknown) => unknown;
  readonly source: (value: unknown) => StateSource;
  readonly derived: (compute: () => unknown) => DerivedSource;
  readonly get: (source: StateSource) => unknown;

  /** Runs with no active effect and no active reaction, so what it makes belongs to none. */
  readonly detached: <Made>(run: () => Made) => Made;

  /** Runs with an effect as the active one and no active reaction. */
  readonly runIn: <Made>(options: {
    readonly effect: Effect;
    readonly run: () => Made;
  }) => Made;

  /** An `$effect`. */
  readonly effect: (run: () => void) => unknown;

  /** Effects of their own, until the function it returns is called. */
  readonly effectRoot: (run: () => void) => () => void;

  /** Whether Svelte is applying changes now. */
  readonly isFlushing: boolean;

  /** The source that holds the present version of a component made for hot updates. */
  readonly versionsOf: (component: unknown) => object | undefined;
  readonly comment: () => RenderedNode;
  readonly isDirty: (effect: Effect) => boolean;
  readonly updateEffect: (effect: Effect) => void;
  readonly flags: EffectFlags;

  /** The component as its template writes it, which an effect remembers. */
  readonly writtenOf: (effect: Effect) => Written | null | undefined;

  /** Gives an effect the component as its new template writes it. */
  readonly rewrite: (written: RewrittenEffect) => void;

  /** Whether `context.js` was read with the edits that report a new context, and what is read of one. */
  readonly isReportingContexts: boolean;

  /** Whether `each.js` was read with the edit that marks an item's effect with its key. */
  readonly isMarkingItems: boolean;

  /** Whether `props.js` was read with the edit that lets a prop become a bound one, and the reverse. */
  readonly isFollowingBinds: boolean;

  /** Whether `branches.js` was read with the edit that lets the end of a branch wait for the swap's. */
  readonly isDeferringLeaves: boolean;
}

const NULLABLE = ["activeEffect", "activeReaction", "componentContext", "devStack"];
const STATUSES = ["isUntracking", "isFlushing"];
const FUNCTIONS = [
  "push",
  "untrack",
  "teardown",
  "set",
  "setNow",
  "source",
  "derived",
  "get",
  "detached",
  "runIn",
  "effect",
  "effectRoot",
  "versionsOf",
  "comment",
  "isDirty",
  "updateEffect",
  "writtenOf",
  "rewrite"
];
const MARKS = ["isReportingContexts", "isMarkingItems", "isDeferringLeaves", "isFollowingBinds"];
const FLAGS = ["BLOCK_EFFECT", "BRANCH_EFFECT", "RENDER_EFFECT", "CLEAN", "INERT", "DESTROYED"];

function hasFlags(value: unknown) {
  const isObject = typeof value === "object" && value !== null;
  return isObject && FLAGS.every(name => typeof Object.getOwnPropertyDescriptor(value, name)?.value === "number");
}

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
  const isComplete = STATUSES.every(name => typeof given.get(name) === "boolean")
    && NULLABLE.every(name => typeof given.get(name) === "object")
    && FUNCTIONS.every(name => typeof given.get(name) === "function")
    && MARKS.every(name => given.get(name) === true);
  return isComplete && hasFlags(given.get("flags")) && typeof given.get("fileSymbol") === "symbol";
}
