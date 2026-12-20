// The module each closure the hot swap's rewrite made was written in, so code
// handed such a closure (an attachment's handler) can be made again when that
// module swaps. A `globalThis` slot, like the dev registry: the closures
// runtime and the renderer may be separate evaluations of this module.
const ORIGINS_KEY = Symbol.for("winui-svelte.dev.closure-origins");

function isOrigins(value: unknown): value is WeakMap<object, string> {
  return value instanceof WeakMap;
}

function existingOrigins() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, ORIGINS_KEY)?.value;
  return isOrigins(existing) ? existing : undefined;
}

/**
 * Notes the module a closure was made by; called by the closures runtime,
 * under the dev server only.
 *
 * @param origin - The closure and its module's file.
 */
export function recordClosureOrigin({ closure, file }: {
  readonly closure: object;
  readonly file: string;
}) {
  const origins = existingOrigins() ?? new WeakMap<object, string>();
  if (existingOrigins() === undefined) {
    Object.defineProperty(globalThis, ORIGINS_KEY, { value: origins });
  }

  origins.set(closure, file);
}

/**
 * The file of the module that made `closure`, or undefined for a function the
 * hot swap did not make (any function of a build).
 *
 * @param closure - The function.
 */
export function closureOriginOf(closure: object) {
  return existingOrigins()?.get(closure);
}

/**
 * Whether two paths name the same module: the rewrite and the module runner
 * write a file's separators differently.
 *
 * @param files - The two paths.
 */
export function isSameModule({ first, second }: {
  readonly first: string;
  readonly second: string;
}) {
  return first.replaceAll("\\", "/") === second.replaceAll("\\", "/");
}
