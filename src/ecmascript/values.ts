/** Something that can be called, on any `this` and with anything. */
export type Callable = (this: unknown, ...parameters: readonly unknown[]) => unknown;

/** An object whose properties may hold anything. */
export type AnyObject = Record<PropertyKey, unknown>;

/** Whether a value is an object, a function included. */
export function isObject(value: unknown): value is AnyObject {
  const isPlainObject = typeof value === "object" && value !== null;
  return isPlainObject || typeof value === "function";
}

/** Whether a value can be called. */
export function isCallable(value: unknown): value is Callable {
  return typeof value === "function";
}

/** The method under a key: undefined when there is none, and a TypeError when it is not a function. */
export function methodOf({ object, key }: {
  readonly object: object;
  readonly key: PropertyKey;
}) {
  const method = isObject(object) ? object[key] : undefined;
  if (method === undefined || method === null) {
    return undefined;
  }

  if (!isCallable(method)) {
    throw new TypeError(`${String(key)} is not a function`);
  }

  return method;
}

/** The options a built-in was given: none reads as an empty object, and a primitive is a TypeError. */
export function optionsOf(value: unknown) {
  if (value === undefined) {
    const none: AnyObject = {};
    return none;
  }

  if (!isObject(value)) {
    throw new TypeError("the options must be an object");
  }

  return value;
}

/** An option that takes one of a few words; the first is what a missing one reads as. */
export function wordOption<const TWord extends string>({ options, key, words }: {
  readonly options: AnyObject;
  readonly key: string;
  readonly words: readonly [TWord, ...TWord[]];
}) {
  const written = options[key];
  const word = written === undefined ? words[0] : words.find(candidate => candidate === written);
  if (word === undefined) {
    throw new TypeError(`${key} must be one of ${words.join(", ")}`);
  }

  return word;
}
