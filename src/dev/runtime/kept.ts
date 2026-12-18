/// <reference types="vite/client" />
import { devRegistry } from "./dev-registry.ts";

/** Options of `kept`. */
export interface KeptOptions<T> {
  /**
   * Tells whether a value kept by an earlier version of the code still fits
   * this one (a plain check of its shape, in place). The value is reused while
   * it passes, and `create` runs again when it does not. Reused always when left out.
   */
  readonly isValid?: (value: unknown) => value is T;
}

function acceptsAny<T>(_value: unknown): _value is T {
  return true;
}

/**
 * The same as `kept`, against the registry it is given, which a test supplies.
 *
 * @param options - The `kept` map, `name`, `create` and `isValid`.
 * @returns The value kept under `name`, or a new one.
 */
export function keepIn<T>({ kept, name, create, isValid = acceptsAny }: {
  readonly kept: Map<string, { readonly value: unknown }>;
  readonly name: string;
  readonly create: () => T;
  readonly isValid?: (value: unknown) => value is T;
}) {
  const existing = kept.get(name);
  if (existing !== undefined && isValid(existing.value)) {
    return existing.value;
  }

  const value = create();
  kept.set(name, { value });
  return value;
}

/**
 * One object per name for as long as the app runs under `winui dev`: a hot swap
 * that evaluates the module again gets the object the earlier evaluation made,
 * so a connection, a store or a timer is not rebuilt (and its state not lost)
 * by an edit. In a production bundle it is `create()` and nothing else.
 *
 * ```ts
 * const socket = kept("socket", () => new Socket(), { isValid: isSocket });
 * ```
 *
 * @param name - The key of the object: one object per name.
 * @param create - Makes the object; runs on first use, and again when the kept one fails `isValid`.
 * @param options - `isValid`: a type guard for the kept object, checked in place.
 * @returns The kept object, or the one `create` made.
 */
export function kept<T>(name: string, create: () => T, options: KeptOptions<T> = {}) {
  const isDev = import.meta.hot !== undefined;
  if (!isDev) {
    return create();
  }

  return keepIn({
    kept: devRegistry().kept,
    name,
    create,
    ...options
  });
}
