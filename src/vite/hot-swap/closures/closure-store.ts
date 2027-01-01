import { hotStore } from "./hot-store.ts";
import type { VariableHistory } from "./replaced-variables.ts";

/** Any function of the app. */
export type Callable = (...parameters: unknown[]) => unknown;
/** The hoisted body of a site: made into a function against the scope object it runs in, and the `this` of an arrow. */
export type Factory = (scope: unknown, self?: unknown) => Callable;

/** The part of Vite's hot context a module's store lives in. */
export interface HotContext {
  readonly data: Record<string, unknown>;
}

/** One site of a module, with the bodies it has and had. */
export interface Slot {
  readonly id: string;
  // The newest factory made under each shape, which is the captured variables with how far out each is.
  readonly factories: Map<string, Factory>;
  // The factories it had, newest last, for a closure whose scope lacks what the newest one reads
  readonly history: Factory[];
  readonly live: Map<string, number>;
  text: string;
}

/** A function declaration a swap can add to a scope made before it: the site of its body. */
export interface Declared {
  readonly site: string;
  readonly shape: string;
  readonly length: number;
  readonly factory: Factory;
}

/** A scope object of the rewritten code: its variables by name, and the one around it. */
export type ScopeObject = Record<string, unknown>;

/** Variables of a function a swap can add to a scope an older version of it made. */
export interface Lent {
  // The path of the function, which the sites inside it begin with
  readonly owner: string;
  readonly names: readonly string[];
  readonly shape: string;
  readonly make: (scope: ScopeObject) => ScopeObject;
}

/** What the evaluations of one module share, in its hot data. */
export interface Store {
  readonly slots: Map<string, Slot>;
  // The module's file, which a report of a closure kept on its code names
  file?: string;
  // Which evaluation of the module is in effect (a store from before has not counted)
  version?: number;
  // How many evaluations began, those that threw among them
  begun?: number;
  // The variables of the module's functions as its last evaluation lends them
  lent?: readonly Lent[];
  // The function declarations of its last evaluation, by name
  declared?: ReadonlyMap<string, readonly Declared[]>;
  // The variables of its functions, and which took the place of which
  variables?: VariableHistory;
  // The instances of functions made where no scope object exists.
  readonly shared: Instances;
  hasEvaluated: boolean;
}

/** By the site and then the shape a function runs in, which is nearly always one. */
export type Instances = Map<Slot, Map<string, Instance>>;

/** One closure of a site: the code it runs now. */
export interface Instance {
  factory: Factory | undefined;
  // The newest factory already weighed for it, so a kept closure is not weighed at every call
  tried?: Factory | undefined;
  // The code the closure was made with, until it has run: its scope can always run that, and the code it ran last
  base: Factory | undefined;
  callable: Callable;
}

const STORE_KEY = "winui-svelte:closures";
/** Counts down the closures of a site as they are collected. */
export const counting = new FinalizationRegistry<{
  slot: Slot;
  shape: string;
}>(({ slot, shape }) => {
  slot.live.set(shape, (slot.live.get(shape) ?? 0) - 1);
});

function isStore(value: unknown): value is Store {
  return typeof value === "object" && value !== null && "slots" in value && value.slots instanceof Map;
}

function emptyStore() {
  const store: Store = {
    slots: new Map(),
    shared: new Map(),
    hasEvaluated: false
  };
  return store;
}

/** The module's store, which its evaluations share. */
export function storeOf(hot: HotContext | undefined) {
  return hotStore({
    hot,
    key: STORE_KEY,
    isStore,
    create: emptyStore
  });
}

/** Counts a closure made at a site. */
export function countLive({ slot, shape }: {
  slot: Slot;
  shape: string;
}) {
  slot.live.set(shape, (slot.live.get(shape) ?? 0) + 1);
}

/** A slot from a store made before `history` existed (the runtime swapped in under a running app). */
export function withHistory(slot: Slot | Omit<Slot, "history">) {
  if ("history" in slot) {
    return slot;
  }

  const upgraded: Slot = Object.assign(slot, { history: [] });
  return upgraded;
}

/** Gives a forwarder the name and length of the function it stands for. */
export function rename({ forwarder, name, length }: {
  forwarder: Callable;
  name: string;
  length: number;
}) {
  Object.defineProperty(forwarder, "name", {
    value: name,
    configurable: true
  });
  Object.defineProperty(forwarder, "length", {
    value: length,
    configurable: true
  });
  return forwarder;
}

/** A closure's code before its first call. */
export function unmade() {
  throw new Error("closure has no code yet");
}
