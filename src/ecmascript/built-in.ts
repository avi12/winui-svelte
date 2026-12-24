/** One call of a built-in: its `this`, and what it was given. */
export interface Invocation {
  readonly self: unknown;
  readonly parameters: readonly unknown[];
}

/** A function of the standard library, as the specification describes it. */
export interface BuiltIn {
  /** What it is a property of, as a script writes it: `Map.prototype`. */
  readonly owner: string;
  /** The object that is. */
  readonly target: object;
  readonly name: string;
  /** Its `length`: how many parameters it takes before the optional ones. */
  readonly length: number;
  readonly call: (invocation: Invocation) => unknown;
}

// A method's shorthand has a name, and cannot be called with `new`, like every built-in
function functionOf({ name, length, call }: BuiltIn) {
  const holder = {
    [name](this: unknown, ...parameters: readonly unknown[]) {
      return call({
        self: this,
        parameters
      });
    }
  };
  const method = holder[name];
  if (method !== undefined) {
    Object.defineProperty(method, "length", {
      value: length,
      configurable: true
    });
  }

  return method;
}

/** Whether the running engine has a built-in of its own, or one was installed. */
export function isPresent({ target, name }: BuiltIn) {
  return Object.hasOwn(target, name);
}

/** Puts a built-in where the specification does: writable, configurable and not enumerable. */
export function install(builtIn: BuiltIn) {
  Object.defineProperty(builtIn.target, builtIn.name, {
    value: functionOf(builtIn),
    writable: true,
    enumerable: false,
    configurable: true
  });
}
