import { counting, countLive, rename, unmade, withHistory } from "./closure-store.ts";
import type { Declared, Factory, Instance, Instances, ScopeObject, Slot, Store } from "./closure-store.ts";
import { ENCLOSING, MADE_BY } from "./emit.ts";
import { replacedIn } from "./replaced-variables.ts";
import { publishClosureReport } from "./report.ts";
import { isClosuresPinned } from "#src/dev/runtime/pinned-closures.js";

// What keeps a body from running in a scope: a variable the scope lacks, and why it cannot be given
interface Lack {
  readonly name: string;
  readonly why: string;
}

const NO_LACK: readonly Lack[] = [];

/** The shape of each factory, and which evaluation of its module it is from. */
export const factoryOrigins = new WeakMap<Factory, {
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
/** The variables of a shape, with how far out each is. */
export function accessesOf(shape: string) {
  const accesses = new Map<string, string>();
  for (const entry of shape.split(SHAPE_SEPARATOR).filter(Boolean)) {
    const [hops = "", name = ""] = entry.split(HOP_SEPARATOR);
    accesses.set(name, hops);
  }

  return accesses;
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

/** The code a function, a method or an accessor of a scope runs now, made once per scope. */
export function callSite({ store, site, shape, scope, base }: {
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

/** The code a closure already runs for the newest factory, when it has been weighed. */
export function settled({ instance, factory }: {
  instance: Instance;
  factory: Factory | undefined;
}) {
  const isSettled = factory !== undefined && (instance.factory === factory || instance.tried === factory);
  return isSettled ? instance.callable : undefined;
}

/**
 * The closure's current code, made from the newest factory it can run when that is not
 * the one already made.
 */
export function run({ instance, factory, slot, store, scope, self }: {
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
