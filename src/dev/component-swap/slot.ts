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
  readonly p: ComponentContext | null;

  /** Whether the component's script and markup have run. */
  readonly i: boolean;
  readonly function?: unknown;
}

/** The component swap of one Svelte runtime, as compiled code and that runtime call it. */
export interface ComponentSwap {
  /** Called by the runtime once a component's context is in place. */
  readonly entered: (context: ComponentContext) => void;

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
