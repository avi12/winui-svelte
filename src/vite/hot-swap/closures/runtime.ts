import { ENCLOSING, MADE_BY } from "./emit.ts";
import { hotStore } from "./hot-store.ts";
import { noteVariables, replacedIn } from "./replaced-variables.ts";
import type { FunctionVariables, VariableHistory } from "./replaced-variables.ts";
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
  readonly factory: Factory;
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
  base: Factory | undefined;
  callable: Callable;
}

// What keeps a body from running in a scope: a variable the scope lacks, and why it cannot be given
interface Lack {
  readonly name: string;
  readonly why: string;
}

const NO_LACK: readonly Lack[] = [];

function unmade() {
  throw new Error("closure has no code yet");
}

const STORE_KEY = "winui-svelte:closures";
// How many earlier factories of a site are kept to fall back on
const HISTORY_LIMIT = 4;
// The shape of each factory, and which evaluation of its module it is from
const factoryOrigins = new WeakMap<Factory, {
  readonly shape: string;
  readonly version: number;
}>();
// The factories a report named for the closures that could not take them
const reportedFactories = new WeakSet<Factory>();
const SHAPE_SEPARATOR = ",";
const HOP_SEPARATOR = ":";
const PATH_SEPARATOR = ">";
const scopeInstances = new WeakMap<object, Instances>();
// The variables a swap made in each scope, which the code that made the scope did not
const lentNames = new WeakMap<object, Set<string>>();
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
  private readonly functions: readonly FunctionVariables[];
  // The bodies of this evaluation, which the scopes it makes can run
  private readonly own = new Map<string, Factory>();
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
  private readonly lent: Lent[] = [];
  private readonly declared = new Map<string, Declared[]>();
  // What the store held before this evaluation, put back if it rolls back
  private before: Pick<Store, "lent" | "declared">;

  constructor({ hot, file, unswappable, functions = [] }: {
    hot: HotContext | undefined;
    file: string;
    unswappable: readonly (readonly [string, string])[];
    // Left out by a module an older version of the rewrite changed
    functions?: readonly FunctionVariables[];
  }) {
    this.store = storeOf(hot);
    this.file = file;
    this.store.file = file;
    this.unswappable = unswappable;
    this.functions = functions;
    this.version = (this.store.begun ?? this.store.version ?? 0) + 1;
    this.store.begun = this.version;
    const { lent = [], declared = new Map<string, Declared[]>() } = this.store;
    this.before = {
      lent,
      declared
    };
    this.store.lent = this.lent;
    this.store.declared = this.declared;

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
    factoryOrigins.set(factory, {
      shape,
      version: this.version
    });
    this.own.set(site, factory);

    if (declares !== undefined) {
      this.declared.set(declares, [...this.declared.get(declares) ?? [], {
        site,
        shape,
        length,
        factory
      }]);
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
      base: this.own.get(site),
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
      scope,
      base: this.own.get(site)
    }).apply(self, args);
  }

  /** Applies the swap once the module has evaluated. */
  commit() {
    this.isCommitted = true;
    this.store.version = this.version;
    this.applyAgain?.();
    this.store.variables ??= new Map();
    noteVariables({
      history: this.store.variables,
      functions: this.functions
    });
    const sites = this.pending.length;
    // Nothing rolls back from here, and what an evaluation holds of the one before keeps every one of them
    this.pending.length = 0;
    this.before = {};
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

    const defined = this.pending.map(({ slot }) => ({
      slot,
      factories: new Map(slot.factories),
      text: slot.text
    }));
    this.applyAgain = () => {
      this.store.lent = this.lent;
      this.store.declared = this.declared;
      for (const { slot, factories, text } of defined) {
        slot.text = text;
        fill({
          slot,
          factories
        });
      }
    };
    Object.assign(this.store, this.before);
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
function callSite({ store, site, shape, scope, base }: {
  store: Store;
  site: string;
  shape: string;
  scope: unknown;
  // The code the function was made with
  base: Factory | undefined;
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
    base,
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

// The function a body reads under `name`, when the new code declares it in a function around the body
function declaredAround({ store, name, site }: {
  store: Store;
  name: string;
  site: string;
}) {
  const around = (store.declared?.get(name) ?? [])
    .filter(({ site: own }) => site.startsWith(own.slice(0, own.lastIndexOf(PATH_SEPARATOR) + 1)));
  return around.length === 1 ? around[0] : undefined;
}

// Puts a function the new code declares into a scope made before it: a forwarder to its
// site, as the new code would have made it there. Returns what keeps it from running there
function addDeclared({ store, target, declared, name, visiting }: {
  store: Store;
  target: ScopeObject;
  declared: Declared;
  name: string;
  visiting: Set<string>;
}) {
  const { site, shape, length, factory } = declared;
  if (visiting.has(site)) {
    return NO_LACK;
  }

  visiting.add(site);
  const lacks: readonly Lack[] = lackOf({
    store,
    site,
    shape,
    scope: target,
    visiting
  });
  if (lacks.length > 0) {
    return lacks;
  }

  const holder = {
    forwarder(...parameters: unknown[]) {
      return callSite({
        store,
        site,
        shape,
        scope: target,
        base: factory
      }).apply(this, parameters);
    }
  };
  target[name] = rename({
    forwarder: holder.forwarder,
    name,
    length
  });
  return NO_LACK;
}

// Whether an older version of the code made the scope: one the current version made has
// its variables, but for those it has not come to yet
function isOlderScope({ store, target }: {
  store: Store;
  target: ScopeObject;
}) {
  return versionOf(target) < (store.version ?? 0);
}

// Which evaluation of the module made the scope
function versionOf(target: ScopeObject) {
  const madeBy = target[MADE_BY];
  return typeof madeBy === "number" ? madeBy : 0;
}

// Makes a variable the new code has in a scope made before it, as the new code would have
// made it there, and returns what keeps it from being made. `site` is the closure that reads
// it, which the variable's function encloses
function addLent({ store, target, name, site, visiting }: {
  store: Store;
  target: ScopeObject;
  name: string;
  site: string;
  visiting: Set<string>;
}) {
  const [found] = (isOlderScope({
    store,
    target
  }) ? store.lent ?? [] : [])
    .filter(({ owner, names }) => names.includes(name) && site.startsWith(`${owner}${PATH_SEPARATOR}`))
    .sort((first, second) => second.owner.length - first.owner.length);
  if (found === undefined) {
    return absent(name);
  }

  const id = `${found.owner}${PATH_SEPARATOR}${name}`;
  if (visiting.has(id)) {
    return NO_LACK;
  }

  visiting.add(id);
  const replaced = replacedIn({
    history: store.variables,
    owner: found.owner,
    name,
    scope: target
  });
  if (replaced !== undefined) {
    return [{
      name,
      why: `took the place of ${replaced}, whose value it would begin without`
    }];
  }

  const lacks: readonly Lack[] = lackOf({
    store,
    site: id,
    shape: found.shape,
    scope: target,
    visiting
  });
  if (lacks.length > 0) {
    return lacks;
  }

  try {
    const made = found.make(target);
    const lent = lentNames.get(target) ?? new Set();
    lentNames.set(target, lent);
    for (const [key, value] of Object.entries(made)) {
      if (!(key in target)) {
        target[key] = value;
        lent.add(key);
      }
    }

    return NO_LACK;
  } catch (error) {
    return [{
      name,
      why: `cannot be made: ${error instanceof Error ? error.message : String(error)}`
    }];
  }
}

function absent(name: string) {
  return [{
    name,
    why: "is not available"
  }];
}

// Whether a scope has a variable a body reads. To a stop, one a swap made there that nothing
// has filled since is none: only the new start would have
function isHeld({ target, name }: {
  target: ScopeObject;
  name: string;
}) {
  const isUnfilled = isClosuresPinned() && target[name] == null && lentNames.get(target)?.has(name) === true;
  return name in target && !isUnfilled;
}

// The first variable a body reads that the scope it would run against lacks and cannot be given
// (none when it can run), adding the functions and variables the new code declares that the
// scope lacks. A scope made by the body's own `version` lacks only what it has not come to yet
function lackOf({ store, site, shape, scope, visiting, version }: {
  store: Store;
  site: string;
  shape: string;
  scope: unknown;
  visiting: Set<string>;
  version?: number;
}) {
  for (const [name, hops] of accessesOf(shape)) {
    const target = scopeAt({
      scope,
      hops: Number(hops)
    });
    const isPresent = target !== undefined && (versionOf(target) === version || isHeld({
      target,
      name
    }));
    if (isPresent) {
      continue;
    }

    const isGiven = target !== undefined && !isClosuresPinned();
    if (!isGiven) {
      return absent(name);
    }

    const declared = declaredAround({
      store,
      name,
      site
    });
    const lacks: readonly Lack[] = declared === undefined ? addLent({
      store,
      target,
      name,
      site,
      visiting
    }) : addDeclared({
      store,
      target,
      declared,
      name,
      visiting
    });
    if (lacks.length > 0) {
      return lacks;
    }
  }

  return NO_LACK;
}

// What keeps a closure of a site from running a factory in its scope
function lackFor({ factory, slot, store, scope }: {
  factory: Factory;
  slot: Slot;
  store: Store;
  scope: unknown;
}) {
  const origin = factoryOrigins.get(factory);
  return origin === undefined ? NO_LACK : lackOf({
    ...origin,
    store,
    site: slot.id,
    scope,
    visiting: new Set()
  });
}

// Says once for each code of a site which variable keeps a closure on the code it had
function reportKept({ factory, slot, store, lack }: {
  factory: Factory;
  slot: Slot;
  store: Store;
  lack: Lack;
}) {
  if (reportedFactories.has(factory)) {
    return;
  }

  reportedFactories.add(factory);
  publishClosureReport({
    file: store.file ?? "",
    sites: 0,
    repointed: [],
    kept: [{
      site: slot.id,
      reason: `made before, keeps its code: ${lack.name} ${lack.why}; make the object again to run the new code`
    }],
    unswappable: []
  });
}

// The newest factory whose variables the scope has: a closure made before a swap that
// added a variable keeps the code it had rather than read the variable as undefined. The
// code the closure last ran, or was made with, comes after the history, which is bounded,
// so that a closure is never left on code its scope cannot run
function runnable({ factory, slot, store, scope, instance }: {
  factory: Factory;
  slot: Slot;
  store: Store;
  scope: unknown;
  instance: Instance;
}) {
  const [lack] = lackFor({
    factory,
    slot,
    store,
    scope
  });
  if (lack === undefined) {
    return factory;
  }

  if (!isClosuresPinned()) {
    reportKept({
      factory,
      slot,
      store,
      lack
    });
  }

  const earlier = withHistory(slot).history.findLast(candidate => lackFor({
    factory: candidate,
    slot,
    store,
    scope
  }).length === 0);
  return earlier ?? instance.factory ?? instance.base ?? factory;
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
    const chosen = runnable({
      factory,
      slot,
      store,
      scope,
      instance
    });
    instance.tried = isClosuresPinned() ? undefined : factory;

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
  functions?: readonly FunctionVariables[];
}) {
  // A swap of this runtime keeps serving swaps (`live-class.ts`).
  const closureModule = liveClass({
    key: Symbol.for("winui-svelte:hot-swap:closure-module"),
    own: () => ClosureModule,
    isClass: (value: unknown): value is typeof ClosureModule => typeof value === "function"
  });
  return new closureModule(options);
}
