/**
 * What a module the hot swap plugin (`plugin.ts`) rewrote calls at run time,
 * under the dev server only: stable forwarders for its functions and classes,
 * and its state carried from one evaluation to the next through
 * `import.meta.hot.data`.
 *
 * A forwarder is the one identity importers ever see for a function or a
 * class: every call (from an importer, a stored callback or a closure of the
 * module's older code) runs the newest implementation. A swap applies when
 * the new code has finished evaluating; one that throws first is rolled back,
 * so the window goes on with the code it had.
 */
import { isSameReading, noteDerived, noteSwap } from "./derived-reads.ts";
import type { DerivedValue, Reading } from "./derived-reads.ts";
import { clearDerivedValues, isDerivedValues, noteDerivedValues } from "./derived-values.ts";
import { lendFields } from "./fields.ts";
import { tableCopyOf } from "./table-copy.ts";
import type { TableCopy } from "./table-copy.ts";
import { hotStore } from "./closures/hot-store.ts";
import { installedMembers, recordMembers, reinstallMembers } from "./installed-members.ts";
import type { MemberRecord } from "./installed-members.ts";
import { liveClass } from "./live-class.ts";
import { carryStatics, migrateKept, MigrationKind } from "./migrate-state.ts";
import { noteFunctionRevision } from "#src/dev/runtime/function-revisions.js";
import { noteMigrated } from "#src/dev/runtime/swap-report.js";

type Callable = (...parameters: unknown[]) => unknown;

interface HotContext {
  readonly data: Record<string, unknown>;
}

interface Slot {
  implementation: Callable;
  readonly forwarder: Callable;
  // Every version the slot has run, so `instanceof` holds for an object
  // any of them made.
  readonly versions: Callable[];
  // The newest version's prototype members as its class defined them (a
  // slot made by an older runtime has none, and installs nothing).
  members?: MemberRecord;
}

// What a value is made from: its initialiser's source, and what that read of the module's imports
interface Making {
  readonly signature: string;
  // One an older runtime kept has none
  readonly made?: readonly Reading[];
}

interface KeptValue extends Making, Pick<DerivedValue, "isState"> {
  readonly read: () => unknown;
  // The value as its initialiser made it (one an older runtime kept has none).
  readonly copy?: TableCopy | null;
}

interface Store {
  readonly slots: Map<string, Slot>;
  values: Map<string, KeptValue>;
  hasEvaluated: boolean;
}

interface Change {
  readonly slot: Slot;
  readonly previous: Callable;
  readonly next: Callable;
  readonly shouldPatchInstances: boolean;
}

// The key of the module's store in `import.meta.hot.data`, which Vite keeps
// for the module across its evaluations.
const STORE_KEY = "winui-svelte:hot-swap";
const CONSTRUCTOR_KEY = "constructor";

// The source of a value whose initialiser threw: the module's next evaluation makes it again
const UNMADE = "";

function isCallable(value: unknown): value is Callable {
  return typeof value === "function";
}

function isStore(value: unknown): value is Store {
  return typeof value === "object" && value !== null && "slots" in value && value.slots instanceof Map;
}

function emptyStore() {
  const store: Store = {
    slots: new Map(),
    values: new Map(),
    hasEvaluated: false
  };
  return store;
}

function storeOf(hot: HotContext | undefined) {
  return hotStore({
    hot,
    key: STORE_KEY,
    isStore,
    create: emptyStore
  });
}

function prototypeOf(version: Callable) {
  const prototype: unknown = Reflect.get(version, "prototype");
  return typeof prototype === "object" ? prototype : null;
}

function isClass(version: Callable) {
  return Reflect.getOwnPropertyDescriptor(version, "prototype")?.writable === false;
}

function isInstanceOfAny({ versions, value }: {
  versions: readonly Callable[];
  value: unknown;
}) {
  const isObject = (typeof value === "object" && value !== null) || typeof value === "function";
  return isObject && versions.some(version => {
    const prototype = prototypeOf(version);
    return prototype !== null && Object.prototype.isPrototypeOf.call(prototype, value ?? {});
  });
}

// A Proxy over a constructible stand-in rather than over the first version:
// a class's `prototype` cannot be redefined, and the forwarder must report the
// newest one. Reads, writes and `in` of static members reach the newest
// version; `instanceof` accepts an object made by any version.
function createSlot(implementation: Callable) {
  function forwarderTarget() {
    // Never runs: the traps below stand in for every call.
  }

  const versions = [implementation];
  const slot: Slot = {
    implementation,
    versions,
    members: recordMembers(prototypeOf(implementation)),
    forwarder: new Proxy(forwarderTarget, {
      apply: (_target, thisArgument, parameters) => Reflect.apply(slot.implementation, thisArgument, parameters),
      construct(_target, parameters, newTarget) {
        // What `new.target` is compared with: a class's own name is the class, and a function's is the forwarder
        const isOwnName = newTarget === slot.forwarder && isClass(slot.implementation);
        const instance: object = Reflect.construct(
          slot.implementation,
          parameters,
          isOwnName ? slot.implementation : newTarget
        );
        return instance;
      },
      get(_target, key) {
        const isInstanceCheck = key === Symbol.hasInstance;
        if (isInstanceCheck) {
          return (value: unknown) => isInstanceOfAny({
            versions,
            value
          });
        }

        // A Proxy's own source reads as native code, and code that sends a
        // function's source to an eval'd worker needs the function's
        const isSourceRead = key === "toString";
        if (isSourceRead) {
          return () => Function.prototype.toString.call(slot.implementation);
        }

        return Reflect.get(slot.implementation, key);
      },
      set: (_target, key, value) => Reflect.set(slot.implementation, key, value),
      has: (_target, key) => Reflect.has(slot.implementation, key)
    })
  };
  return slot;
}

// Objects made by an older class keep their prototype; its methods and
// accessors are replaced by the newest class's, so they run the new code too.
function adoptMethods({ versions, next }: {
  versions: readonly Callable[];
  next: Callable;
}) {
  const nextPrototype = prototypeOf(next);
  if (nextPrototype === null) {
    return;
  }

  for (const version of versions) {
    const prototype = prototypeOf(version);
    const isOlder = prototype !== null && prototype !== nextPrototype;
    if (!isOlder) {
      continue;
    }

    for (const key of Reflect.ownKeys(nextPrototype)) {
      const descriptor = Reflect.getOwnPropertyDescriptor(nextPrototype, key);
      const isMember = key !== CONSTRUCTOR_KEY && descriptor !== undefined;
      if (isMember) {
        Reflect.defineProperty(prototype, key, descriptor);
      }
    }

    lendFields({
      prototype,
      next: nextPrototype
    });
  }
}

/** One evaluation of a rewritten module: what it keeps, forwards and commits. */
export class ModuleSwap {
  private readonly isPackage: boolean;
  private readonly store: Store;
  private readonly previousValues: ReadonlyMap<string, KeptValue>;
  private readonly makings = new Map<string, Making>();
  private readonly derivedValues: DerivedValue[] = [];
  private readonly data: object | undefined;
  private readonly held = new Map<string, KeptValue>();
  private readonly changes: Change[] = [];
  private readonly changedKeys = new Set<string>();
  private readonly migrated: {
    readonly key: string;
    readonly kind: string;
    readonly apply: () => void;
  }[] = [];
  private isCommitted = false;

  constructor({ hot, isPackage }: {
    hot: HotContext | undefined;
    isPackage: boolean;
  }) {
    this.isPackage = isPackage;
    this.data = hot?.data;
    this.store = storeOf(hot);
    this.previousValues = this.store.values;

    if (this.store.hasEvaluated) {
      // The module's code runs synchronously up to its first top-level await:
      // by this microtask it has committed, or it threw (or awaits), and the
      // window keeps the code it had until it commits.
      queueMicrotask(() => this.rollBackUnlessCommitted());
    }
  }

  /** Whether the previous evaluation kept a value under `key`, made by the same source. */
  has({ key, signature, reads }: {
    key: string;
    signature: string;
    /** The imports the initialiser reads: a value made from another one is made again. */
    reads?: DerivedValue["reads"] | undefined;
  }) {
    const now = reads?.() ?? [];
    this.makings.set(key, {
      signature,
      made: now
    });
    const previous = this.previousValues.get(key);
    const isSame = previous?.signature === signature && (reads === undefined || isSameReading({
      made: previous.made ?? now,
      now
    }));
    const isChanged = previous !== undefined && !isSame;
    if (this.isPackage && isChanged) {
      this.changedKeys.add(key);
    }

    return isSame;
  }

  /**
   * A value made from imports: kept like any other while they are the same,
   * and made again in place once one is not (`derived-reads.ts`).
   */
  derived({ key, signature, isKept, isPattern, reads, variables, make, assign }: Pick<DerivedValue, "key" | "reads" | "variables"> & {
    signature: string;
    /** Whether the module's next evaluation takes the value over. */
    isKept: boolean;
    /** Whether the value is taken apart into `variables`, rather than what the one of them holds. */
    isPattern: boolean;
    make: () => unknown;
    assign: (value: unknown) => void;
  }) {
    const previous = this.previousValues.get(key);
    const isHeldState = previous?.isState?.() === true;
    const isTaken = this.has({
      key,
      signature,
      reads: isHeldState ? undefined : reads
    }) && isKept;
    let source = isTaken ? previous?.read() : make();
    const value = {
      key,
      signature,
      reads,
      variables,
      made: reads(),
      before: this.derivedValues.at(-1),
      read: () => isPattern ? source : variables()[0],
      isState: () => isTaken && isHeldState || !Object.is(value.read(), source),
      remake() {
        value.signature = UNMADE;
        source = make();
        assign(source);
        value.signature = signature;
      }
    };
    this.held.set(key, value);
    this.derivedValues.push(value);
    return source;
  }

  /** A value made from imports that its initialiser alone cannot make again: the swap report names it when one swaps. */
  stays({ key, reads }: Pick<DerivedValue, "key" | "reads">) {
    this.derivedValues.push({
      key,
      reads,
      made: reads(),
      before: this.derivedValues.at(-1),
      variables: () => []
    });
  }

  private makingOf(key: string) {
    return this.makings.get(key) ?? { signature: UNMADE };
  }

  /** The previous evaluation's value under `key`, kept again for the next. */
  take(key: string) {
    const previous = this.previousValues.get(key);
    const value = previous?.read();
    if (isDerivedValues(value)) {
      noteDerivedValues(value);
    }

    this.held.set(key, {
      ...this.makingOf(key),
      read: () => value,
      ...previous?.copy !== undefined && {
        copy: previous.copy
      }
    });
    return value;
  }

  /** Keeps `value` under `key` for the next evaluation. */
  hold<TValue>({ key, value }: {
    key: string;
    value: TValue;
  }) {
    if (isDerivedValues(value)) {
      noteDerivedValues(value);
    }

    const previous = this.previousValues.get(key);
    const old = previous?.read();
    const isChanged = this.changedKeys.delete(key) && old !== undefined && !isDerivedValues(value);
    const copy = this.isPackage ? tableCopyOf(value) : null;
    const migration = isChanged ? migrateKept({
      old,
      fresh: value,
      copy: previous?.copy ?? null
    }) : undefined;
    const kept = migration === undefined ? value : migration.value;
    if (migration !== undefined) {
      this.migrated.push({
        key,
        kind: migration.kind,
        apply: migration.apply
      });
    }

    this.held.set(key, {
      ...this.makingOf(key),
      read: () => kept,
      copy
    });
    return kept;
  }

  /** The stable forwarder for the function or class under `key`, now running `value`. */
  forward<TValue>({ key, value, shouldPatchInstances }: {
    key: string;
    value: TValue;
    shouldPatchInstances: boolean;
  }) {
    if (!isCallable(value)) {
      return value;
    }

    const slot = this.store.slots.get(key);
    if (slot === undefined) {
      const created = createSlot(value);
      this.store.slots.set(key, created);
      noteFunctionRevision({
        forwarder: created.forwarder,
        revision: created.versions.length
      });
      return created.forwarder;
    }

    this.changes.push({
      slot,
      previous: slot.implementation,
      next: value,
      shouldPatchInstances
    });
    slot.implementation = value;
    return slot.forwarder;
  }

  /**
   * Applies the swap once the module has evaluated: `readers` read the
   * module's `let` bindings as they are when the next evaluation starts.
   */
  commit(readers: readonly (readonly [string, () => unknown])[]) {
    this.isCommitted = true;
    for (const { slot, next, shouldPatchInstances } of this.changes) {
      slot.implementation = next;

      if (this.isPackage) {
        carryStatics({
          previous: slot.versions.at(-1) ?? next,
          next
        });
      }

      const latest = slot.versions.at(-1) ?? next;
      const installed = installedMembers({
        prototype: prototypeOf(latest),
        record: slot.members ?? recordMembers(prototypeOf(latest))
      });
      if (shouldPatchInstances) {
        adoptMethods({
          versions: slot.versions,
          next
        });
      }

      slot.members = recordMembers(prototypeOf(next));
      reinstallMembers({
        prototypes: [...slot.versions, next].map(prototypeOf),
        installed
      });
      slot.versions.push(next);
      noteFunctionRevision({
        forwarder: slot.forwarder,
        revision: slot.versions.length
      });
    }

    for (const { key, kind, apply } of this.migrated) {
      apply();
      noteMigrated({
        subject: key,
        how: kind
      });
    }

    const isPackageSwap = this.isPackage && this.store.hasEvaluated;
    if (isPackageSwap) {
      clearDerivedValues();
    }

    const values = new Map(this.held);
    for (const [key, read] of readers) {
      if (this.changedKeys.delete(key)) {
        noteMigrated({
          subject: key,
          how: MigrationKind.REINITIALISED
        });
      }

      values.set(key, {
        ...this.makingOf(key),
        read
      });
    }

    if (this.store.hasEvaluated) {
      noteSwap();
    }

    this.store.values = values;
    this.store.hasEvaluated = true;
    noteDerived({
      data: this.data,
      values: this.derivedValues
    });
  }

  private rollBackUnlessCommitted() {
    if (this.isCommitted) {
      return;
    }

    for (const { slot, previous } of this.changes) {
      slot.implementation = previous;
    }
  }
}

// A swap of this runtime keeps serving swaps (`live-class.ts`); a function,
// since a constant is not initialised either while the module evaluates again.
function moduleSwapClass() {
  return liveClass({
    key: Symbol.for("winui-svelte:hot-swap:module-swap"),
    own: () => ModuleSwap,
    isClass: (value: unknown): value is typeof ModuleSwap => typeof value === "function"
  });
}

/** Starts an evaluation of a rewritten module; the plugin passes `import.meta.hot`. */
export function beginSwap(hot: HotContext | undefined) {
  return new (moduleSwapClass())({
    hot,
    isPackage: false
  });
}

/**
 * Starts an evaluation of a module of the package the app is built on: the
 * state it holds survives a changed initialiser or class (`migrate-state.ts`)
 * instead of handing importers an empty registry.
 */
export function beginPackageSwap(hot: HotContext | undefined) {
  return new (moduleSwapClass())({
    hot,
    isPackage: true
  });
}
