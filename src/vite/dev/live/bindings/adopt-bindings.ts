import { createRequire } from "node:module";

/**
 * Takes a rebuilt binding file into a running thread. A generated wrapper
 * holds only its native object, so the members of the new class can be
 * defined on the class the live objects already have: they run the new code,
 * `instanceof` holds, and no second class set exists. The module is evaluated
 * again first, off to the side, so a file that throws changes nothing.
 */
const STATIC_BUILT_IN = new Set<PropertyKey>(["prototype", "name", "length", "caller", "arguments"]);
const PROTOTYPE_BUILT_IN = new Set<PropertyKey>(["constructor"]);
const CLASS_SOURCE = "class";
const CACHE_PREFIX = "_";

type Cache = NodeJS.Dict<NodeJS.Module>;
type Members = Record<PropertyKey, unknown>;

/** A class: its statics, and the prototype its objects have. */
interface ClassLike extends Members {
  readonly prototype: Members;
}

/** A file to take, and where the code that is loaded came from (the same file unless a package moved). */
export interface AdoptedBinding {
  readonly held: string;
  readonly incoming: string;
}

function ownKeysOf(value: object) {
  return [...Object.getOwnPropertyNames(value), ...Object.getOwnPropertySymbols(value)];
}

function isMembers(value: unknown): value is Members {
  return typeof value === "function" || typeof value === "object" && value !== null;
}

function isClass(value: unknown): value is ClassLike {
  return typeof value === "function" && Function.prototype.toString.call(value).startsWith(CLASS_SOURCE);
}

// A static field that only caches (`__defaultActivationFactory`, `_s_I…`): the loaded one keeps its own
function isCache({ key, descriptor }: {
  readonly key: PropertyKey;
  readonly descriptor: PropertyDescriptor;
}) {
  return typeof key === "string" && key.startsWith(CACHE_PREFIX) && "value" in descriptor && typeof descriptor.value !== "function";
}

function copyMembers({ from, to, builtIn }: {
  readonly from: Members;
  readonly to: Members;
  /** The names the language gives every class, which are no part of what it adds. */
  readonly builtIn: ReadonlySet<PropertyKey>;
}) {
  for (const key of ownKeysOf(from)) {
    const descriptor = Object.getOwnPropertyDescriptor(from, key);
    const isCopied = descriptor !== undefined && !builtIn.has(key) && !isCache({
      key,
      descriptor
    });
    if (isCopied) {
      Object.defineProperty(to, key, {
        ...descriptor,
        configurable: true
      });
    }
  }

  for (const key of ownKeysOf(to)) {
    const descriptor = Object.getOwnPropertyDescriptor(to, key);
    const isDropped = descriptor !== undefined && !builtIn.has(key) && !(key in from) && !isCache({
      key,
      descriptor
    });
    if (isDropped) {
      delete to[key];
    }
  }
}

// The new class keeps working for what it makes: its objects are the old class's too, and the old class's are its own
function adoptClass({ held, incoming }: {
  readonly held: ClassLike;
  readonly incoming: ClassLike;
}) {
  copyMembers({
    from: incoming.prototype,
    to: held.prototype,
    builtIn: PROTOTYPE_BUILT_IN
  });
  copyMembers({
    from: incoming,
    to: held,
    builtIn: STATIC_BUILT_IN
  });
  Object.setPrototypeOf(incoming.prototype, held.prototype);
  Object.defineProperty(incoming, Symbol.hasInstance, {
    configurable: true,
    value(this: object, instance: unknown) {
      const isOwn = this === incoming;
      const isInherited: boolean = Function.prototype[Symbol.hasInstance].call(this, instance);
      const isMade = isMembers(instance) && held.prototype.isPrototypeOf(instance);
      return isOwn ? isMade : isInherited;
    }
  });
}

function defineLike({ target, name, descriptor }: {
  readonly target: object;
  readonly name: string;
  readonly descriptor: PropertyDescriptor;
}) {
  Object.defineProperty(target, name, {
    ...descriptor,
    configurable: true
  });
}

// A class keeps its identity; a constant, a frozen enum or a function takes the place of the old one
function adoptExports({ held, incoming }: {
  readonly held: Members;
  readonly incoming: Members;
}) {
  const names = Object.getOwnPropertyNames(incoming);
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(incoming, name);
    if (descriptor === undefined) {
      continue;
    }

    const isLoadedValue = name in held && "value" in descriptor;
    const heldValue = isLoadedValue ? held[name] : undefined;
    const isUnchanged = isLoadedValue && heldValue === descriptor.value;
    if (isUnchanged) {
      continue;
    }

    const isClassPair = isClass(heldValue) && isClass(descriptor.value);
    if (isClassPair) {
      adoptClass({
        held: heldValue,
        incoming: descriptor.value
      });
      continue;
    }

    defineLike({
      target: held,
      name,
      descriptor
    });
  }

  for (const name of Object.getOwnPropertyNames(held)) {
    if (!names.includes(name)) {
      delete held[name];
    }
  }
}

/**
 * Evaluates the bindings again and gives their members to the ones that are
 * loaded; returns the exports objects that changed (see `followCommonJsNames`).
 * A file that throws puts the cache back as it was and throws: nothing of the
 * loaded classes was touched by then.
 */
export function adoptBindings({ bindings, cache }: {
  readonly bindings: readonly AdoptedBinding[];
  readonly cache: Cache;
}) {
  const before = new Set(Object.keys(cache));
  const loaded = new Map<string, NodeJS.Module>();
  for (const { held } of bindings) {
    const module = cache[held];
    if (module === undefined || !isMembers(module.exports)) {
      throw new Error(`${held} is not a loaded module with an exports object`);
    }

    loaded.set(held, module);
  }

  const evicted = new Map<string, NodeJS.Module>();
  for (const { incoming } of bindings) {
    const module = cache[incoming];
    if (module !== undefined) {
      evicted.set(incoming, module);
      delete cache[incoming];
    }
  }

  function putBack() {
    for (const key of Object.keys(cache)) {
      if (!before.has(key)) {
        delete cache[key];
      }
    }

    for (const [key, module] of evicted) {
      cache[key] = module;
    }
  }

  const fresh = new Map<string, Members>();
  try {
    for (const { incoming } of bindings) {
      const exports: unknown = createRequire(incoming)(incoming);
      if (!isMembers(exports)) {
        throw new Error(`${incoming} exports no object`);
      }

      fresh.set(incoming, exports);
    }
  } catch (error) {
    putBack();
    throw error;
  }

  const adopted: Members[] = [];
  for (const { held, incoming } of bindings) {
    const module = loaded.get(held);
    const exports: unknown = module?.exports;
    const replacement = fresh.get(incoming);
    const isAdoptable = module !== undefined && isMembers(exports) && replacement !== undefined;
    if (!isAdoptable) {
      continue;
    }

    adoptExports({
      held: exports,
      incoming: replacement
    });
    cache[held] = module;
    cache[incoming] = module;
    adopted.push(exports);
  }

  return adopted;
}
