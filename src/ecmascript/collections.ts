import type { BuiltIn, Invocation } from "./built-in.ts";
import { isCallable, isObject, methodOf } from "./values.ts";
import type { Callable } from "./values.ts";

/** The methods both kinds of map share, taken from the engine's own prototype. */
interface Store {
  readonly owner: string;
  readonly target: object;
  readonly has: Callable;
  readonly get: Callable;
  readonly set: Callable;
  /** The key as the map keeps it; one it cannot keep is a TypeError. */
  readonly keyOf: (key: unknown) => unknown;
}

function canBeHeldWeakly(key: unknown) {
  const isOwnSymbol = typeof key === "symbol" && Symbol.keyFor(key) === undefined;
  return isOwnSymbol || isObject(key);
}

function weakKeyOf(key: unknown) {
  if (!canBeHeldWeakly(key)) {
    throw new TypeError("the key of a WeakMap must be an object or a symbol that is not registered");
  }

  return key;
}

// A map keeps -0 as 0
function mapKeyOf(key: unknown) {
  return key === 0 ? 0 : key;
}

function getOrInsert(store: Store) {
  return ({ self, parameters: [written, value] }: Invocation) => {
    // The engine's `has` refuses a `this` that is no map, before the key is looked at
    store.has.call(self, undefined);
    const key = store.keyOf(written);
    const isKept = store.has.call(self, key) === true;
    if (isKept) {
      return store.get.call(self, key);
    }

    store.set.call(self, key, value);
    return value;
  };
}

function getOrInsertComputed(store: Store) {
  return ({ self, parameters: [written, callback] }: Invocation) => {
    store.has.call(self, undefined);
    const key = store.keyOf(written);
    if (!isCallable(callback)) {
      throw new TypeError("the callback is not a function");
    }

    const isKept = store.has.call(self, key) === true;
    if (isKept) {
      return store.get.call(self, key);
    }

    const value = callback.call(undefined, key);
    // The callback may have put the key in: the value it gave wins
    store.set.call(self, key, value);
    return value;
  };
}

// Read once, so a map keeps working when a script replaces its prototype's methods
function engineMethod({ target, key }: {
  readonly target: object;
  readonly key: "get" | "has" | "set";
}) {
  const method = methodOf({
    object: target,
    key
  });
  if (method === undefined) {
    throw new TypeError(`the engine's map has no ${key}`);
  }

  return method;
}

function builtInsOf({ owner, target, keyOf }: Pick<Store, "owner" | "target" | "keyOf">) {
  const store: Store = {
    owner,
    target,
    has: engineMethod({
      target,
      key: "has"
    }),
    get: engineMethod({
      target,
      key: "get"
    }),
    set: engineMethod({
      target,
      key: "set"
    }),
    keyOf
  };
  return [
    {
      owner,
      target,
      name: "getOrInsert",
      length: 2,
      call: getOrInsert(store)
    }, {
      owner,
      target,
      name: "getOrInsertComputed",
      length: 2,
      call: getOrInsertComputed(store)
    }
  ] satisfies BuiltIn[];
}

/** `getOrInsert` and `getOrInsertComputed` of `Map` and `WeakMap`. */
export function collectionBuiltIns() {
  return [
    ...builtInsOf({
      owner: "Map.prototype",
      target: Map.prototype,
      keyOf: mapKeyOf
    }), ...builtInsOf({
      owner: "WeakMap.prototype",
      target: WeakMap.prototype,
      keyOf: weakKeyOf
    })
  ];
}
