import { DomErrorName } from "#src/web-apis/events/dom-exception.js";
import { z } from "zod";

const BYTES_PER_MEBIBYTE = 1_048_576;

const QUOTA_MEBIBYTES = 5;

export const QUOTA_CHARACTERS = QUOTA_MEBIBYTES * BYTES_PER_MEBIBYTE;

export const STORAGE_EVENT = "storage";

export const storedItems = z.record(z.string(), z.string());

/** The `storage` event: what changed, in which storage. */
export class StorageEvent extends Event {
  readonly key: string | null;
  readonly oldValue: string | null;
  readonly newValue: string | null;
  readonly url: string;
  readonly storageArea: Storage | null;

  /** Made when a storage changes and `shouldNotifySelf` is on. */
  constructor(type: string, init: {
    key?: string | null;
    oldValue?: string | null;
    newValue?: string | null;
    url?: string;
    storageArea?: Storage | null;
  } = {}) {
    super(type);
    this.key = init.key ?? null;
    this.oldValue = init.oldValue ?? null;
    this.newValue = init.newValue ?? null;
    this.url = init.url ?? "";
    this.storageArea = init.storageArea ?? null;
  }
}

/** What a `Storage` reports and asks for. */
interface StorageHooks {
  readonly onChange: (change: {
    key: string | null;
    oldValue: string | null;
    newValue: string | null;
  }) => void;
  readonly quotaCharacters: number;
}

function sizeOf(items: ReadonlyMap<string, string>) {
  let total = 0;
  for (const [key, value] of items) {
    total += key.length + value.length;
  }

  return total;
}

const targets = new WeakMap<object, {
  items: Map<string, string>;
  hooks: StorageHooks;
}>();

function stateOf(storage: object) {
  const state = targets.get(storage);
  const isUnknown = state === undefined;
  if (isUnknown) {
    throw new TypeError("Illegal invocation");
  }

  return state;
}

/**
 * `localStorage` and `sessionStorage`: string keys and values, read
 * synchronously from memory. Properties work like `getItem` and `setItem`
 * (`storage.theme = "dark"`).
 */
export class Storage {
  /** Made by `installWebStorage`. */
  constructor(options: {
    items: Map<string, string>;
    hooks: StorageHooks;
  }) {
    const proxy = new Proxy(this, propertyHandler);
    targets.set(this, options);
    targets.set(proxy, options);

    return proxy;
  }

  /** The number of stored keys. */
  get length() {
    return stateOf(this).items.size;
  }

  /** The key at an index, or null past the end. */
  key(index: number) {
    return [...stateOf(this).items.keys()][index] ?? null;
  }

  /** The value stored under a key, or null. */
  getItem(key: string) {
    return stateOf(this).items.get(String(key)) ?? null;
  }

  /**
   * Stores a value.
   *
   * @throws {DOMException} `QuotaExceededError` when the storage would pass 5 MiB characters.
   */
  setItem(key: string, value: string) {
    const { items, hooks } = stateOf(this);
    const name = String(key);
    const text = String(value);
    const oldValue = items.get(name) ?? null;
    const isUnchanged = oldValue === text;
    if (isUnchanged) {
      return;
    }

    const growth = name.length + text.length - (oldValue === null ? 0 : name.length + oldValue.length);
    const isOverQuota = sizeOf(items) + growth > hooks.quotaCharacters;
    if (isOverQuota) {
      throw new DOMException(`Failed to execute 'setItem' on 'Storage': Setting the value of '${name}' exceeded the quota.`, DomErrorName.QUOTA_EXCEEDED);
    }

    items.set(name, text);
    hooks.onChange({
      key: name,
      oldValue,
      newValue: text
    });
  }

  /** Removes a key. */
  removeItem(key: string) {
    const { items, hooks } = stateOf(this);
    const name = String(key);
    const oldValue = items.get(name);
    const isAbsent = oldValue === undefined;
    if (isAbsent) {
      return;
    }

    items.delete(name);
    hooks.onChange({
      key: name,
      oldValue,
      newValue: null
    });
  }

  /** Removes every key. */
  clear() {
    const { items, hooks } = stateOf(this);
    const isEmpty = items.size === 0;
    if (isEmpty) {
      return;
    }

    items.clear();
    hooks.onChange({
      key: null,
      oldValue: null,
      newValue: null
    });
  }

  get [Symbol.toStringTag]() {
    return "Storage";
  }
}

function isNamed({ storage, property }: {
  storage: Storage;
  property: string | symbol;
}) {
  return typeof property === "string" && !(property in Storage.prototype) && stateOf(storage).items.has(property);
}

const propertyHandler: ProxyHandler<Storage> = {
  get(target, property, receiver) {
    const isStored = isNamed({
      storage: target,
      property
    });
    return isStored ? target.getItem(String(property)) : Reflect.get(target, property, receiver);
  },
  set(target, property, value) {
    const isName = typeof property === "string";
    if (!isName) {
      return false;
    }

    target.setItem(property, value);
    return true;
  },
  has(target, property) {
    return isNamed({
      storage: target,
      property
    }) || property in target;
  },
  deleteProperty(target, property) {
    const isName = typeof property === "string";
    if (isName) {
      target.removeItem(property);
    }

    return true;
  },
  ownKeys(target) {
    return [...stateOf(target).items.keys()];
  },
  getOwnPropertyDescriptor(target, property) {
    const isStored = isNamed({
      storage: target,
      property
    });
    if (!isStored) {
      return undefined;
    }

    return {
      value: target.getItem(String(property)),
      writable: true,
      enumerable: true,
      configurable: true
    };
  }
};
