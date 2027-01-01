/**
 * The values a module makes from its imports (a validator compiled from a
 * schema, a view listed from it). Importers do not evaluate again when a
 * module swaps, so such a value would stay the one made from the older code.
 * Each rewritten module says what each of them reads and how it is made
 * (`transform.ts`), and once an update applied those that read another value
 * now are made again in place, by their own initialiser alone: what else the
 * module holds (a live connection) and did (a listener it added) stays as it is.
 */

/** An import an initialiser reads, and the names of the members it takes of it. */
export type Reading = readonly [root: unknown, ...path: string[]];

/** A top-level value made from imports. */
export interface DerivedValue {
  readonly key: string;
  /** What its initialiser reads, as it is now. */
  readonly reads: () => readonly Reading[];
  /** The variables it is in, as importers read them. */
  readonly variables: () => readonly unknown[];
  /** The one before it in its module, which it may be made from. */
  readonly before: DerivedValue | undefined;
  /** What `reads` answered when it was made. */
  made: readonly Reading[];
  /** Whether the app assigned its variable since: that is the app's state then, and no longer made from anything. */
  readonly isState?: () => boolean;
  /** Runs its initialiser again; absent where that alone would not do. */
  readonly remake?: () => void;
}

/** A value that reads what an update changed, and what became of it. */
interface StaleValue {
  /** The value and its module's path, for the swap report. */
  readonly subject: string;
  readonly isRemade: boolean;
  /** What its initialiser threw; it keeps the value it had then. */
  readonly error?: unknown;
}

const VALUES_KEY = "winui-svelte:hot-swap:derived-reads";
const HAS_SWAPPED: unique symbol = Symbol.for("winui-svelte:hot-swap:derived-reads:has-swapped");

type HotData = object | undefined;

// The thread's, whichever copy of this module asks
function swapState() {
  const holder: Record<typeof HAS_SWAPPED, boolean | undefined> = Object(globalThis);
  return holder;
}

function isPlain(value: unknown): value is object {
  const isObject = typeof value === "object" && value !== null;
  const prototype: unknown = isObject ? Object.getPrototypeOf(value) : undefined;
  return Array.isArray(value) || prototype === Object.prototype || prototype === null;
}

// The same value, or the same contents of plain objects and lists, which a module writes anew each time it evaluates
function isSameValue(pair: {
  readonly made: unknown;
  readonly now: unknown;
}) {
  // An object may hold itself
  const compared = new Map<unknown, unknown>();
  const pending = [pair];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    const { made, now } = current;
    const isKnown = Object.is(made, now) || compared.has(made) && compared.get(made) === now;
    if (isKnown) {
      continue;
    }

    const isComparable = isPlain(made) && isPlain(now) && Array.isArray(made) === Array.isArray(now);
    if (!isComparable) {
      return false;
    }

    compared.set(made, now);
    const older = Object.entries(made);
    const newer = Object.entries(now);
    const hasSameKeys = older.length === newer.length && older.every(([key], i) => key === newer[i]?.[0]);
    if (!hasSameKeys) {
      return false;
    }

    pending.push(
      ...older.map(([, value], i) => ({
      made: value,
      now: newer[i]?.[1]
    }))
    );
  }

  return true;
}

function memberOf([root, ...path]: Reading) {
  let value = root;
  for (const name of path) {
    const holder: Record<string, unknown> = Object(value);
    value = holder[name];
  }

  return value;
}

/** Whether what was read is what would be read now: a member of the same object is, whatever the app did to it. */
export function isSameReading({ made, now }: {
  readonly made: readonly Reading[];
  readonly now: readonly Reading[];
}) {
  return made.length === now.length && made.every((reading, i) => {
    const current = now[i] ?? [undefined];
    return Object.is(reading[0], current[0]) || isSameValue({
      made: memberOf(reading),
      now: memberOf(current)
    });
  });
}

/** Keeps a module's derived values in its hot data, in place of those of its evaluation before. */
export function noteDerived({ data, values }: {
  readonly data: HotData;
  readonly values: readonly DerivedValue[];
}) {
  if (data !== undefined) {
    Object.assign(data, { [VALUES_KEY]: values });
  }
}

function isNoted(data: HotData): data is { readonly [VALUES_KEY]: readonly DerivedValue[] } {
  return data !== undefined && VALUES_KEY in data;
}

function derivedIn(data: HotData) {
  return isNoted(data) ? data[VALUES_KEY] : [];
}

/** Notes that a module swapped: what its importers read changed by that, and not by the app. */
export function noteSwap() {
  swapState()[HAS_SWAPPED] = true;
}

/**
 * Takes what every value reads now for what it was made from, before an update
 * applies: a binding the app itself changed since is no reason to make a value
 * again. Not when a module swapped outside an update (the package's own code),
 * which the update that begins has yet to follow.
 */
export function settleReads(modules: ReadonlyMap<string, HotData>) {
  if (swapState()[HAS_SWAPPED]) {
    return;
  }

  for (const value of [...modules.values()].flatMap(derivedIn)) {
    value.made = value.reads();
  }
}

/**
 * Makes again each value in `modules` (their hot data by path) that reads
 * another value than it was made from: once each, after those it is made from.
 */
export function remakeDerived(modules: ReadonlyMap<string, HotData>) {
  const paths = new Map([...modules].flatMap(([path, data]) => derivedIn(data).map(value => [value, path])));
  // What the values read, by the value that made it, before any is made again
  const made = [...paths.keys()].flatMap(maker => maker.variables().map(variable => ({
    maker,
    variable
  })));
  const makers = Map.groupBy(made, ({ variable }) => variable);
  const stale = new Map<DerivedValue, StaleValue>();
  const visited = new Set<DerivedValue>();

  function visit(value: DerivedValue | undefined) {
    if (value === undefined || visited.has(value)) {
      return;
    }

    visited.add(value);
    visit(value.before);
    for (const { maker } of value.reads().flatMap(([root]) => makers.get(root) ?? [])) {
      visit(maker);
    }

    const now = value.reads();
    const isDone = stale.has(value) || value.isState?.() === true || isSameReading({
      made: value.made,
      now
    });
    if (isDone) {
      return;
    }

    value.made = now;
    let error: unknown;
    try {
      value.remake?.();
    } catch (thrown) {
      error = thrown;
    }

    stale.set(value, {
      subject: `${value.key} of ${paths.get(value)}`,
      isRemade: value.remake !== undefined && error === undefined,
      error
    });
  }

  // Of two made from each other, the one visited first waits for a second pass
  let count = 0;
  do {
    count = stale.size;
    visited.clear();
    for (const value of paths.keys()) {
      visit(value);
    }
  } while (stale.size > count);
  swapState()[HAS_SWAPPED] = false;
  return [...stale.values()];
}
