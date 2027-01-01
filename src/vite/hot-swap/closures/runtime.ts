import { ENCLOSING, MADE_BY } from "./emit.ts";
import { hotStore } from "./hot-store.ts";
import { publishClosureReport } from "./report.ts";
import { liveClass } from "#src/vite/hot-swap/live-class.js";
import { isClosuresPinned } from "#src/dev/runtime/pinned-closures.js";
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
  // The factories it had, newest last, for a closure whose scope lacks what the newest one reads
  readonly history: Factory[];
  readonly live: Map<string, number>;
  text: string;
}

// A function declaration a swap can add to a scope made before it: the site of its body
interface Declared {
  readonly site: string;
  readonly shape: string;
  readonly length: number;
}

// Variables of a function a swap can add to a scope an older version of it made
interface Lent {
  // The path of the function, which the sites inside it begin with
  readonly owner: string;
  readonly names: readonly string[];
  readonly shape: string;
  readonly make: (scope: ScopeObject) => ScopeObject;
}

interface Store {
  readonly slots: Map<string, Slot>;
  // The module's file, which a report of a closure kept on its code names
  file?: string;
  // How many times the module evaluated (a store from before has not counted)
  version?: number;
  // The variables of the module's functions as its last evaluation lends them
  lent?: readonly Lent[];
  // The function declarations of the module by name (made lazily: a store from before has none)
  declared?: Map<string, Declared[]>;
  // The instances of functions made where no scope object exists.
  readonly shared: Instances;
  hasEvaluated: boolean;
}

// By the site and then the shape a function runs in, which is nearly always one
type Instances = Map<Slot, Map<string, Instance>>;

interface Pending {
  readonly slot: Slot;
  readonly shape: string;
  readonly previous: ReadonlyMap<string, Factory>;
  readonly previousText: string;
}

interface Instance {
  factory: Factory | undefined;
  // The newest factory already weighed for it, so a kept closure is not weighed at every call
  tried?: Factory | undefined;
  // The code the closure was made with, until it has run: its scope can always run that, and the code it ran last
  base?: Factory | undefined;
  callable: Callable;
}

function unmade() {
  throw new Error("closure has no code yet");
}

const STORE_KEY = "winui-svelte:closures";
// How many earlier factories of a site are kept to fall back on
const HISTORY_LIMIT = 4;
// The factory each was made under
const factoryShapes = new WeakMap<Factory, string>();
const SHAPE_SEPARATOR = ",";
const HOP_SEPARATOR = ":";
const PATH_SEPARATOR = ">";
const scopeInstances = new WeakMap<object, Instances>();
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

function fill({ slot, factories }: {
  slot: Slot;
  factories: ReadonlyMap<string, Factory>;
}) {
  slot.factories.clear();
  for (const [shape, factory] of factories) {
    slot.factories.set(shape, factory);
  }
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
  /** Which evaluation of the module this is, which the scope objects it makes carry. */
  readonly version: number;
  private isCommitted = false;
  // Puts back what this evaluation defined, for one that commits after a top-level `await`
  private applyAgain: (() => void) | undefined;
  private lentBefore: readonly Lent[];
  private readonly lent: Lent[] = [];
  // The declarations before this evaluation, put back if it rolls back
  private declaredBefore: Map<string, Declared[]> | undefined;

  constructor({ hot, file, unswappable }: {
    hot: HotContext | undefined;
    file: string;
    unswappable: readonly (readonly [string, string])[];
  }) {
    this.store = storeOf(hot);
    this.file = file;
    this.store.file = file;
    this.unswappable = unswappable;
    this.version = (this.store.version ?? 0) + 1;
    this.lentBefore = this.store.lent ?? [];
    this.store.lent = this.lent;

    if (this.store.hasEvaluated) {
      queueMicrotask(() => this.rollBackUnlessCommitted());
    }
  }

  /** Registers the body of a site: the newest body for every closure of the site that can run it. */
  define({ site, shape, factory, declares, length = 0 }: {
    site: string;
    shape: string;
    factory: Factory;
    declares?: string;
    length?: number;
  }) {
    const existing = this.store.slots.get(site);
    const slot = existing === undefined ? {
      id: site,
      factories: new Map<string, Factory>(),
      history: [],
      live: new Map<string, number>(),
      text: ""
    } : withHistory(existing);
    factoryShapes.set(factory, shape);

    if (declares !== undefined) {
      this.addDeclaration({
        name: declares,
        declared: {
          site,
          shape,
          length
        }
      });
    }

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
    for (const replaced of new Set(slot.factories.values())) {
      const isKept = replaced !== factory && !slot.history.includes(replaced);
      if (isKept) {
        slot.history.push(replaced);
      }
    }

    slot.history.splice(0, Math.max(slot.history.length - HISTORY_LIMIT, 0));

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

  /** Registers how variables of a function begin, for the scopes older versions of it made (`lent-values.ts`). */
  lend(variables: Lent) {
    this.lent.push(variables);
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

    const { factories } = slot;
    const instance: Instance = {
      factory: undefined,
      base: factories.get(shape),
      callable: unmade
    };
    const { store } = this;
    const known = slot;
    function forwarder(...parameters: unknown[]) {
      const factory = factories.get(shape);
      const callable = settled({
        instance,
        factory
      }) ?? run({
        instance,
        factory,
        slot: known,
        store,
        scope,
        self
      });
      return callable(...parameters);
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
    // The caller's `arguments`, handed on as they are
    args: unknown[];
  }) {
    return callSite({
      store: this.store,
      site,
      shape,
      scope
    }).apply(self, args);
  }

  private addDeclaration({ name, declared }: {
    name: string;
    declared: Declared;
  }) {
    this.store.declared ??= new Map();
    this.declaredBefore ??= new Map(this.store.declared);
    const others = (this.store.declared.get(name) ?? []).filter(entry => entry.site !== declared.site);
    this.store.declared.set(name, [...others, declared]);
  }

  /** Applies the swap once the module has evaluated. */
  commit() {
    this.isCommitted = true;
    this.store.version = this.version;
    this.applyAgain?.();
    const sites = this.pending.length;
    // Nothing rolls back from here, and what an evaluation holds of the one before keeps every one of them
    this.pending.length = 0;
    this.lentBefore = [];
    this.declaredBefore = undefined;
    this.applyAgain = undefined;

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
      sites,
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

    const { declared } = this.store;
    const defined = this.pending.map(({ slot }) => ({
      slot,
      factories: new Map(slot.factories),
      text: slot.text
    }));
    this.applyAgain = () => {
      this.store.lent = this.lent;

      if (declared !== undefined) {
        this.store.declared = declared;
      }

      for (const { slot, factories, text } of defined) {
        slot.text = text;
        fill({
          slot,
          factories
        });
      }
    };
    this.store.lent = this.lentBefore;

    if (this.declaredBefore !== undefined) {
      this.store.declared = this.declaredBefore;
    }

    for (const { slot, previous, previousText } of this.pending.reverse()) {
      slot.text = previousText;
      fill({
        slot,
        factories: previous
      });
    }
  }
}

function instancesOf(scope: object) {
  const existing = scopeInstances.get(scope);
  if (existing !== undefined) {
    return existing;
  }

  const created: Instances = new Map();
  scopeInstances.set(scope, created);
  return created;
}

// A slot from a store made before `history` existed (the runtime swapped in under a running app)
function withHistory(slot: Slot | Omit<Slot, "history">) {
  if ("history" in slot) {
    return slot;
  }

  const upgraded: Slot = Object.assign(slot, { history: [] });
  return upgraded;
}

// A scope object of the rewritten code: its variables by name, and the one around it
type ScopeObject = Record<string, unknown>;

function isScopeObject(value: unknown): value is ScopeObject {
  return typeof value === "object" && value !== null;
}

function scopeAt({ scope, hops }: {
  scope: unknown;
  hops: number;
}) {
  let current: unknown = scope;
  for (let i = 0; i < hops; i++) {
    current = isScopeObject(current) ? current[ENCLOSING] : undefined;
  }

  return isScopeObject(current) ? current : undefined;
}

// The code a function, a method or an accessor of a scope runs now, made once per scope
function callSite({ store, site, shape, scope }: {
  store: Store;
  site: string;
  shape: string;
  scope: unknown;
}) {
  const slot = store.slots.get(site);
  const factory = slot?.factories.get(shape);
  if (slot === undefined || factory === undefined) {
    throw new Error(`closure site ${site} was not defined`);
  }

  const instances = isScopeObject(scope) ? instancesOf(scope) : store.shared;
  const byShape = instances.get(slot) ?? new Map<string, Instance>();
  const existing = byShape.get(shape);
  const callable = existing === undefined ? undefined : settled({
    instance: existing,
    factory
  });
  if (callable !== undefined) {
    return callable;
  }

  const instance = existing ?? {
    factory: undefined,
    base: factory,
    callable: unmade
  };
  if (existing === undefined) {
    instances.set(slot, byShape);
    byShape.set(shape, instance);
    countLive({
      slot,
      shape
    });
    counting.register(instance, {
      slot,
      shape
    });
  }

  return run({
    instance,
    factory,
    slot,
    store,
    scope,
    self: undefined
  });
}

// Puts a function the new code declares into a scope made before it: a forwarder to its
// site, as the new code would have made it there
function addDeclared({ store, target, name, visiting }: {
  store: Store;
  target: ScopeObject;
  name: string;
  visiting: Set<string>;
}) {
  const candidates = store.declared?.get(name) ?? [];
  const [declared] = candidates;
  const isUnique = candidates.length === 1 && declared !== undefined;
  const isSettled = !isUnique || visiting.has(declared.site);
  if (isSettled) {
    return isUnique;
  }

  visiting.add(declared.site);
  const isReady = lackOf({
    store,
    site: declared.site,
    shape: declared.shape,
    scope: target,
    visiting
  }) === undefined;
  if (!isReady) {
    return false;
  }

  const { site, shape, length } = declared;
  const holder = {
    forwarder(...parameters: unknown[]) {
      return callSite({
        store,
        site,
        shape,
        scope: target
      }).apply(this, parameters);
    }
  };
  target[name] = rename({
    forwarder: holder.forwarder,
    name,
    length
  });
  return true;
}

// Whether an older version of the code made the scope: one the current version made has
// its variables, but for those it has not come to yet
function isOlderScope({ store, target }: {
  store: Store;
  target: ScopeObject;
}) {
  const madeBy = target[MADE_BY];
  const made = typeof madeBy === "number" ? madeBy : 0;
  return made < (store.version ?? 0);
}

// Makes a variable the new code has in a scope made before it, as the new code would have
// made it there. `site` is the closure that reads it, which the variable's function encloses
function addLent({ store, target, name, site, visiting }: {
  store: Store;
  target: ScopeObject;
  name: string;
  site: string;
  visiting: Set<string>;
}) {
  if (!isOlderScope({
    store,
    target
  })) {
    return false;
  }

  const [found] = (store.lent ?? [])
    .filter(({ owner, names }) => names.includes(name) && site.startsWith(`${owner}${PATH_SEPARATOR}`))
    .sort((first, second) => second.owner.length - first.owner.length);
  const id = `${found?.owner}${PATH_SEPARATOR}${name}`;
  const isSettled = found === undefined || visiting.has(id);
  if (isSettled) {
    return found !== undefined;
  }

  visiting.add(id);
  const isReady = lackOf({
    store,
    site: id,
    shape: found.shape,
    scope: target,
    visiting
  }) === undefined;
  if (!isReady) {
    return false;
  }

  const made = found.make(target);
  for (const [key, value] of Object.entries(made)) {
    if (!(key in target)) {
      target[key] = value;
    }
  }

  return true;
}

// The first variable a body reads that the scope it would run against lacks and cannot be given
// (undefined when it can run), adding the functions and variables the new code declares that the
// scope lacks
function lackOf({ store, site, shape, scope, visiting }: {
  store: Store;
  site: string;
  shape: string;
  scope: unknown;
  visiting: Set<string>;
}) {
  for (const [name, hops] of accessesOf(shape)) {
    const target = scopeAt({
      scope,
      hops: Number(hops)
    });
    if (target === undefined) {
      return name;
    }

    const isPresent = name in target || (!isClosuresPinned() && addDeclared({
      store,
      target,
      name,
      visiting
    })) || (!isClosuresPinned() && addLent({
      store,
      target,
      name,
      site,
      visiting
    }));
    if (!isPresent) {
      return name;
    }
  }

  return undefined;
}

// The newest factory whose variables the scope has: a closure made before a swap that
// added a variable keeps the code it had rather than read the variable as undefined. The
// code the closure last ran and the code it was made with come after the history, which is
// bounded, so that a closure is never left on code its scope cannot run
function runnable({ factory, slot, store, scope, instance }: {
  factory: Factory;
  slot: Slot;
  store: Store;
  scope: unknown;
  instance: Instance;
}) {
  const earlier = [instance.factory, instance.base].filter(candidate => candidate !== undefined);
  const candidates = [factory, ...[...withHistory(slot).history].reverse(), ...earlier];
  for (const candidate of candidates) {
    const shape = factoryShapes.get(candidate);
    const isReady = shape === undefined || lackOf({
      store,
      site: slot.id,
      shape,
      scope,
      visiting: new Set()
    }) === undefined;
    if (isReady) {
      return candidate;
    }
  }

  return instance.factory ?? instance.base ?? factory;
}

// Says which variable keeps a closure on the code it had, once for each code it could not take
function reportKept({ factory, slot, store, scope }: {
  factory: Factory;
  slot: Slot;
  store: Store;
  scope: unknown;
}) {
  const shape = factoryShapes.get(factory);
  const lacking = shape === undefined ? undefined : lackOf({
    store,
    site: slot.id,
    shape,
    scope,
    visiting: new Set()
  });
  if (lacking === undefined) {
    return;
  }

  publishClosureReport({
    file: store.file ?? "",
    sites: 0,
    repointed: [],
    kept: [{
      site: slot.id,
      reason: `made before, keeps its code: ${lacking} is not available; make the object again to run the new code`
    }],
    unswappable: []
  });
}

// The code a closure already runs for the newest factory, when it has been weighed
function settled({ instance, factory }: {
  instance: Instance;
  factory: Factory | undefined;
}) {
  const isSettled = factory !== undefined && (instance.factory === factory || instance.tried === factory);
  return isSettled ? instance.callable : undefined;
}

// The closure's current code, made from the newest factory it can run when that is not
// the one already made.
function run({ instance, factory, slot, store, scope, self }: {
  instance: Instance;
  factory: Factory | undefined;
  slot: Slot;
  store: Store;
  scope: unknown;
  self: unknown;
}) {
  if (factory === undefined) {
    throw new Error("closure has no code");
  }

  const isStale = instance.factory !== factory && instance.tried !== factory;
  if (isStale) {
    const isPinned = isClosuresPinned();
    instance.tried = isPinned ? undefined : factory;
    const chosen = runnable({
      factory,
      slot,
      store,
      scope,
      instance
    });
    if (chosen !== factory) {
      reportKept({
        factory,
        slot,
        store,
        scope
      });
    }

    if (chosen !== instance.factory) {
      instance.callable = chosen(scope, self);
      instance.factory = chosen;
      instance.base = undefined;
    }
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
