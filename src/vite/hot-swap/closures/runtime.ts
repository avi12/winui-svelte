import { hotStore } from "./hot-store.ts";
import { publishClosureReport } from "./report.ts";
import { liveClass } from "#src/vite/hot-swap/live-class.js";
import { recordClosureOrigin } from "#src/dev/runtime/closure-origins.js";

/**
 * What a module the closure rewrite (`index.ts`) changed calls at run time,
 * under the dev server only. Each function written inside another is a site:
 * its body is hoisted to a factory the module registers (`define`) when it
 * evaluates, and the function itself is a forwarder (`arrow`, `call`) that runs
 * the newest body for its site against the scope object it was made with.
 * A swap registers the new factories, and every closure made before it runs the
 * new code from its next call; a call already running (an async function, a
 * generator) goes on with the code it started with.
 */
type Callable = (...parameters: unknown[]) => unknown;
type Factory = (scope: unknown, self?: unknown) => Callable;

interface HotContext {
  readonly data: Record<string, unknown>;
}

interface Slot {
  readonly id: string;
  // The newest factory made under each shape, which is the captured variables with how far out each is.
  readonly factories: Map<string, Factory>;
  readonly live: Map<string, number>;
  text: string;
}

interface Store {
  readonly slots: Map<string, Slot>;
  // The instances of functions made where no scope object exists.
  readonly shared: Map<string, Instance>;
  hasEvaluated: boolean;
}

interface Pending {
  readonly slot: Slot;
  readonly shape: string;
  readonly previous: ReadonlyMap<string, Factory>;
  readonly previousText: string;
}

interface Instance {
  factory: Factory | undefined;
  callable: Callable;
}

function unmade() {
  throw new Error("closure has no code yet");
}

const STORE_KEY = "winui-svelte:closures";
const SHAPE_SEPARATOR = ",";
const HOP_SEPARATOR = ":";
const scopeInstances = new WeakMap<object, Map<string, Instance>>();
const counting = new FinalizationRegistry<{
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

function storeOf(hot: HotContext | undefined) {
  return hotStore({
    hot,
    key: STORE_KEY,
    isStore,
    create: emptyStore
  });
}

function accessesOf(shape: string) {
  const accesses = new Map<string, string>();
  for (const entry of shape.split(SHAPE_SEPARATOR).filter(Boolean)) {
    const [hops = "", name = ""] = entry.split(HOP_SEPARATOR);
    accesses.set(name, hops);
  }

  return accesses;
}

// Two shapes agree when no variable is reached through a different number of scopes.
function conflictOf({ older, newer }: {
  older: string;
  newer: string;
}) {
  const known = accessesOf(older);
  for (const [name, hops] of accessesOf(newer)) {
    const knownHops = known.get(name);
    if (knownHops !== undefined && knownHops !== hops) {
      return name;
    }
  }

  return undefined;
}

function countLive({ slot, shape }: {
  slot: Slot;
  shape: string;
}) {
  slot.live.set(shape, (slot.live.get(shape) ?? 0) + 1);
}

function rename({ forwarder, name, length }: {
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

/** One evaluation of a rewritten module: the bodies it registers and the closures it makes. */
export class ClosureModule {
  private readonly store: Store;
  private readonly file: string;
  private readonly unswappable: readonly (readonly [string, string])[];
  private readonly pending: Pending[] = [];
  private readonly changed = new Set<string>();
  private readonly kept: {
     site: string;
     reason: string 
  }[] = [];
  private isCommitted = false;

  constructor({ hot, file, unswappable }: {
    hot: HotContext | undefined;
    file: string;
    unswappable: readonly (readonly [string, string])[];
  }) {
    this.store = storeOf(hot);
    this.file = file;
    this.unswappable = unswappable;

    if (this.store.hasEvaluated) {
      queueMicrotask(() => this.rollBackUnlessCommitted());
    }
  }

  /** Registers the body of a site: the newest body for every closure of the site that can run it. */
  define({ site, shape, factory }: {
    site: string;
    shape: string;
    factory: Factory;
  }) {
    const slot = this.store.slots.get(site) ?? {
      id: site,
      factories: new Map<string, Factory>(),
      live: new Map<string, number>(),
      text: ""
    };
    this.store.slots.set(site, slot);
    this.pending.push({
      slot,
      shape,
      previous: new Map(slot.factories),
      previousText: slot.text
    });
    const text = String(factory);
    if (slot.text !== "" && slot.text !== text) {
      this.changed.add(site);
    }

    slot.text = text;
    for (const older of slot.factories.keys()) {
      const name = conflictOf({
        older,
        newer: shape
      });
      if (name === undefined) {
        slot.factories.set(older, factory);
      } else if (!this.kept.some(entry => entry.site === site)) {
        this.kept.push({
          site,
          reason: `the variable '${name}' is reached through a different scope; closures made before keep their code`
        });
      }
    }

    slot.factories.set(shape, factory);
  }

  /** The forwarder for an arrow made here, which keeps its `this` as `self`. */
  arrow({ site, shape, scope, self, name, length }: {
    site: string;
    shape: string;
    scope: unknown;
    self: unknown;
    name: string;
    length: number;
  }) {
    const slot = this.store.slots.get(site);
    if (slot === undefined) {
      throw new Error(`closure site ${site} was not defined`);
    }

    const instance: Instance = {
      factory: undefined,
      callable: unmade
    };
    const { factories } = slot;
    function forwarder(...parameters: unknown[]) {
      return run({
        instance,
        factory: factories.get(shape),
        scope,
        self
      })(...parameters);
    }

    countLive({
      slot,
      shape
    });
    counting.register(forwarder, {
      slot,
      shape
    });
    recordClosureOrigin({
      closure: forwarder,
      file: this.file
    });
    return rename({
      forwarder,
      name,
      length
    });
  }

  /** Runs the newest body of a function, a method or an accessor of the scope it was made in. */
  call({ site, shape, scope, self, args }: {
    site: string;
    shape: string;
    scope: unknown;
    self: unknown;
    args: ArrayLike<unknown>;
  }) {
    const slot = this.store.slots.get(site);
    const factory = slot?.factories.get(shape);
    if (slot === undefined || factory === undefined) {
      throw new Error(`closure site ${site} was not defined`);
    }

    const instances = typeof scope === "object" && scope !== null ? instancesOf(scope) : this.store.shared;
    const key = `${site}${HOP_SEPARATOR}${shape}`;
    const instance = instances.get(key) ?? {
      factory: undefined,
      callable: unmade
    };
    if (!instances.has(key)) {
      instances.set(key, instance);
      countLive({
        slot,
        shape
      });
      counting.register(instance, {
        slot,
        shape
      });
    }

    const callable = run({
      instance,
      factory,
      scope,
      self: undefined
    });
    return callable.apply(self, Array.from(args));
  }

  /** Applies the swap once the module has evaluated. */
  commit() {
    this.isCommitted = true;

    if (!this.store.hasEvaluated) {
      this.store.hasEvaluated = true;
      return;
    }

    const repointed = [...this.changed].map(site => {
      const slot = this.store.slots.get(site);
      const counts = [...slot?.live.values() ?? []];
      let closures = 0;
      for (const count of counts) {
        closures += Math.max(count, 0);
      }

      return {
        site,
        closures
      };
    });
    publishClosureReport({
      file: this.file,
      sites: this.pending.length,
      repointed,
      kept: this.kept,
      unswappable: this.unswappable.map(([site, reason]) => ({
        site,
        reason
      }))
    });
  }

  private rollBackUnlessCommitted() {
    if (this.isCommitted) {
      return;
    }

    for (const { slot, previous, previousText } of this.pending.reverse()) {
      slot.text = previousText;
      slot.factories.clear();
      for (const [shape, factory] of previous) {
        slot.factories.set(shape, factory);
      }
    }
  }
}

function instancesOf(scope: object) {
  const existing = scopeInstances.get(scope);
  if (existing !== undefined) {
    return existing;
  }

  const created = new Map<string, Instance>();
  scopeInstances.set(scope, created);
  return created;
}

// The closure's current code, made from the newest factory when that is not the one already made.
function run({ instance, factory, scope, self }: {
  instance: Instance;
  factory: Factory | undefined;
  scope: unknown;
  self: unknown;
}) {
  if (factory === undefined) {
    throw new Error("closure has no code");
  }

  const isStale = instance.factory !== factory;
  if (isStale) {
    instance.callable = factory(scope, self);
    instance.factory = factory;
  }

  return instance.callable;
}

/** Starts an evaluation of a rewritten module; the rewrite passes `import.meta.hot`. */
export function openClosures(options: {
  hot: HotContext | undefined;
  file: string;
  unswappable: readonly (readonly [string, string])[];
}) {
  // A swap of this runtime keeps serving swaps (`live-class.ts`).
  const closureModule = liveClass({
    key: Symbol.for("winui-svelte:hot-swap:closure-module"),
    own: () => ClosureModule,
    isClass: (value: unknown): value is typeof ClosureModule => typeof value === "function"
  });
  return new closureModule(options);
}
