/**
 * What a kept value made from an import reads: the module that imported it does
 * not evaluate again when the import swaps, so its value would stay the one made
 * from the older import (a validator built from a schema the edit just
 * changed). Each rewritten module notes the values its kept initialisers read,
 * and the runner evaluates a module again once one of them is another value.
 */

/** What a kept initialiser read when it ran. */
export interface Reading {
  readonly reads: () => readonly unknown[];
  readonly identity: string;
}

type Readings = Map<object, readonly Reading[]>;

const SLOT = Symbol.for("winui-svelte:hot-swap:derived-reads");
const MAXIMUM_ROUNDS = 8;

// The runtime may be loaded twice in a thread (by the runner and by Node): both must number a value alike
const IDENTITIES_SLOT = Symbol.for("winui-svelte:hot-swap:derived-reads:identities");

interface Identities {
  readonly known: WeakMap<object, number>;
  last: number;
}

function identities() {
  const holder: Record<symbol, Identities | undefined> = Object(globalThis);
  const numbers = holder[IDENTITIES_SLOT] ?? {
    known: new WeakMap(),
    last: 0
  };
  holder[IDENTITIES_SLOT] = numbers;
  return numbers;
}

function identityOfValue(value: unknown) {
  const isReference = typeof value === "function" || typeof value === "object" && value !== null;
  if (!isReference) {
    return `${typeof value}:${String(value)}`;
  }

  const numbers = identities();
  const known = numbers.known.get(value);
  if (known !== undefined) {
    return `#${known}`;
  }

  numbers.last += 1;
  numbers.known.set(value, numbers.last);
  return `#${numbers.last}`;
}

/** A string that is the same for the same values: objects and functions by identity, the rest by value. */
export function identityOf(values: readonly unknown[]) {
  return values.map(identityOfValue).join(",");
}

function allReadings() {
  const holder: Record<symbol, Readings | undefined> = Object(globalThis);
  const readings = holder[SLOT] ?? new Map<object, readonly Reading[]>();
  holder[SLOT] = readings;
  return readings;
}

/** Notes what the module whose `hot.data` is `data` read, in place of what it noted before. */
export function noteReadings({ data, readings }: {
  readonly data: object;
  readonly readings: readonly Reading[];
}) {
  if (readings.length === 0) {
    allReadings().delete(data);
    return;
  }

  allReadings().set(data, readings);
}

/** The `hot.data` of each of `modules` that read a value that is another value now. */
export function staleModules(modules: ReadonlySet<object>) {
  const stale = new Set<object>();
  for (const [data, readings] of allReadings()) {
    if (!modules.has(data)) {
      continue;
    }

    const isStale = readings.some(({ reads, identity }) => identityOf(reads()) !== identity);
    if (isStale) {
      stale.add(data);
    }
  }

  return stale;
}

/** How many rounds of modules made from modules that were made again a swap may take. */
export const DERIVED_ROUNDS = MAXIMUM_ROUNDS;
