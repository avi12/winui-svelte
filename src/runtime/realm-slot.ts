/**
 * One value per realm, kept in a `globalThis` slot: a module the dev server
 * evaluated again, a second copy of this package (a thread's bundle and the
 * copy its module runner loaded) and the runner all reach the one value, made
 * on first use.
 *
 * @returns The realm's value under `key`.
 */
export function realmSlot<TValue>({ key, isValue, create }: {
  /** A `Symbol.for` key, so that every copy names the same slot. */
  readonly key: symbol;
  /** Whether the slot already holds a value of this shape. */
  readonly isValue: (value: unknown) => value is TValue;
  readonly create: () => NoInfer<TValue>;
}) {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, key)?.value;
  if (isValue(existing)) {
    return existing;
  }

  const created = create();
  Object.defineProperty(globalThis, key, { value: created });
  return created;
}
