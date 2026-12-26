import type { RenderedNode, StateSource } from "./internals.ts";
import type { ComponentRecord, Effect, LiveChild, Place, Written } from "./records.ts";

// What a compiled component and Svelte's patched runtime reach of the
// component swap, from a `globalThis` slot the runtime's hot module
// replacement fills: neither imports the swap's logic, so without a filled
// slot (a worker, a build) state is made as Svelte makes it. The slot holds
// one swap per instance of Svelte's runtime, since two copies of Svelte share
// no effects and no sources.

/** The global (`Symbol.for` of this name) that holds the component swaps, by the `push` of the Svelte runtime each serves. */
export const COMPONENT_SWAP_SLOT = "winui-svelte.dev.component-swap";

/** The property (`Symbol.for` of this name) a compiled component carries its list of written components on. */
export const COMPONENT_SITES = "winui-svelte.dev.component-sites";

/** The property (`Symbol.for` of this name) a compiled component carries its `ComponentCode` on. */
export const COMPONENT_CODE = "winui-svelte.dev.component-code";

/** What tells whether a component that evaluated again is still the same. */
export interface ComponentCode {
  /** A fingerprint of the compiled module. */
  readonly code: string;

  /** What the module imports, as it is now. */
  readonly imports: () => readonly unknown[];
}

/** One `$state` of a component, or of a class or function the component's script calls. */
export interface StateSite {
  /** The name Svelte labels the state with (`count`, `Counter.count`). */
  readonly label: string;

  /** A fingerprint of the initialiser: the state is kept while it stays the same. */
  readonly signature: string;

  /** Whether the state is a proxy the variable holds directly, not a source. */
  readonly isProxy?: boolean;

  /** The module of a state made in a function or a class; absent for a variable of the component's own script. */
  readonly helper?: string;

  /** Whether the initialiser reads a parameter or a local of the function it is in, or `this`. */
  readonly isParameterised?: boolean;

  /** Whether the function or class the state is in takes parameters, so two of its instances may differ. */
  readonly hasParameters?: boolean;
}

/** A statement of the component's script that calls a function or makes an instance. */
export interface MakingSite {
  /** The statement: what it declares, and a fingerprint of its text. */
  readonly statement: string;

  /** Whether the statement passes a function with parameters, as `items.map(item => new Row(item))` does. */
  readonly hasParameters?: boolean;
}

/** What Svelte's component context is read for. */
export interface ComponentContext {
  /** The context of the component around this one. */
  p: ComponentContext | null;

  /** The contexts the component set or inherited; null while it asked for none. */
  readonly c: Map<unknown, unknown> | null;

  /** Whether the component's script and markup have run. */
  readonly i: boolean;
  readonly function?: unknown;
}

/** The contexts a component reads. */
export interface ContextRead {
  readonly context: ComponentContext;
  readonly keys: Iterable<unknown>;
}

/** A branch of an `{#if}`, a `{#key}` or a rendered snippet that another takes the place of. */
export interface LeavingBranch {
  readonly effect: Effect;

  /** Ends the branch for good. */
  readonly destroy: () => void;
}

/** Where a component is rendered, and with what. */
interface Destination {
  readonly parent: Effect;
  readonly anchor: RenderedNode;
  readonly context: ComponentContext | null;
  readonly written: Written | null | undefined;
  readonly place: Place | undefined;
  readonly props: object;

  /** Its position among its owner's children; last when absent. */
  readonly iSibling?: number | undefined;

  /** The effect it goes in front of; last when absent. */
  readonly next?: Effect | null;
}

/** A live component a new version renders, before it is moved there. */
export interface Claim extends Destination {
  readonly record: ComponentRecord;
  readonly block: Effect;
}

/** A version of a component that is to take the place of the one on screen. */
export interface Update {
  /** The source that holds the version on screen. */
  readonly shown: StateSource;
  readonly next: unknown;

  /** Puts the version in the source. */
  readonly apply: () => void;
}

/** What Svelte calls to read a prop, or with a value to write it. */
export type PropAccessor = (...values: unknown[]) => unknown;

/** A prop a component may write to, whose accessor Svelte makes for good as the component is made. */
export interface PropAccess {
  readonly props: object;
  readonly key: PropertyKey;
  readonly make: () => PropAccessor;
}

/** A mount of one version of a component, which its patched `hmr.js` reports to. */
export interface Mounting {
  /** The version being mounted. */
  readonly component: object;

  /** The wrapper's file. */
  readonly file: unknown;

  /** What `render` gave for the component. */
  readonly child: LiveChild;
}

/** A component the runtime is about to make. */
export interface Rendering {
  readonly file: unknown;

  /** The source that holds its present version. */
  readonly current: object;

  /** The object its parent gets, which its versions fill with what they export. */
  readonly exports: object;
  readonly anchor: RenderedNode;
  readonly props: object;
  readonly setAnchor: (anchor: RenderedNode) => void;
}

/** The component swap of one Svelte runtime, as compiled code and that runtime call it. */
export interface ComponentSwap {
  /** Called by the runtime once a component's context is in place. */
  readonly entered: (context: ComponentContext) => void;

  /** Called by the runtime when a component reads contexts of those around it. */
  readonly readContexts: (read: ContextRead) => void;

  /**
   * Called by the runtime right before a branch leaves the screen.
   *
   * @returns What is to end the branch; undefined for what the runtime does.
   */
  readonly leaving: (branch: LeavingBranch) => (() => void) | undefined;

  /** Called for an effect that threw as it ran. */
  readonly threw: (effect: Effect) => void;

  /** The accessor of a prop the app may bind, which follows whether it is bound; undefined for the one Svelte makes. */
  readonly bindable: (access: PropAccess) => PropAccessor | undefined;

  /** The state of a site: the one the version before had, or a new one. */
  readonly keep: <State>(site: StateSite & { readonly create: () => State }) => State;

  /** Runs a statement, so the states made in it are known by it. */
  readonly within: <Made>(site: MakingSite & { readonly create: () => Made }) => Made;
}

function isSwapMap(value: unknown): value is WeakMap<object, ComponentSwap> {
  return value instanceof WeakMap;
}

/**
 * The component swaps of this realm, by the `push` function of the Svelte
 * runtime each serves; undefined until the first is filled in.
 */
export function componentSwaps() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, Symbol.for(COMPONENT_SWAP_SLOT))?.value;
  return isSwapMap(existing) ? existing : undefined;
}

/**
 * Fills in the component swap of one Svelte runtime.
 *
 * @param options - The runtime's `push` function, and its swap.
 */
export function fillComponentSwap({ runtime, swap }: {
  readonly runtime: object;
  readonly swap: ComponentSwap;
}) {
  const existing = componentSwaps();
  if (existing !== undefined) {
    existing.set(runtime, swap);
    return;
  }

  Object.defineProperty(globalThis, Symbol.for(COMPONENT_SWAP_SLOT), {
    value: new WeakMap([[runtime, swap]]),
    configurable: true
  });
}
