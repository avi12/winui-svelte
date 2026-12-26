import type { ComponentRecord, Effect } from "#src/dev/component-swap/records.js";
import type { ComponentContext } from "#src/dev/component-swap/slot.js";

// Which contexts a component reads from around it. Svelte copies a context's
// map as a component is made, so a component that moves under a new version
// goes on with what it read: it moves only while that is still what is there.
// The copies in it are brought up to date, for what is made in it later.

function mapAround(context: ComponentContext | null) {
  let current = context;
  while (current !== null && current.c === null) {
    current = current.p;
  }

  return current?.c ?? new Map<unknown, unknown>();
}

function inherited({ context, key }: {
  readonly context: ComponentContext | null;
  readonly key: unknown;
}) {
  return mapAround(context).get(key);
}

/**
 * Gives the components in a moved one the contexts around its new place, for
 * those they inherited from around the old one.
 *
 * @param options - The effects of the component, and the contexts around its old and its new place.
 */
export function renewContexts({ effects, before, after }: {
  readonly effects: () => Iterable<Effect>;
  readonly before: ComponentContext | null;
  readonly after: ComponentContext | null;
}) {
  const old = mapAround(before);
  const present = mapAround(after);
  const changed = [...new Set([...old.keys(), ...present.keys()])].filter(key => old.has(key) !== present.has(key) || old.get(key) !== present.get(key));
  if (changed.length === 0) {
    return;
  }

  const maps = new Set([...effects()].map(({ ctx }) => ctx?.c));
  for (const map of maps) {
    // The one around the new place is up to date
    const isCopy = map != null && map !== present && map !== old;
    if (!isCopy) {
      continue;
    }

    for (const key of changed) {
      const isInherited = map.has(key) === old.has(key) && map.get(key) === old.get(key);
      if (!isInherited) {
        continue;
      }

      const isGiven = present.has(key);
      if (isGiven) {
        map.set(key, present.get(key));
      } else {
        map.delete(key);
      }
    }
  }
}

/**
 * Notes that a component read a context, for it and for each component it is
 * written in, up to the one that set it. A component that only shows it (a
 * flyout around it) can move without it.
 *
 * @param options - The component's context, the key, and the record of a context.
 */
export function noteContextRead({ context, key, recordOf }: {
  readonly context: ComponentContext;
  readonly key: unknown;
  readonly recordOf: (context: ComponentContext) => ComponentRecord | undefined;
}) {
  const value = context.c?.get(key);
  let reader = recordOf(context);
  let current: ComponentContext | null = context;
  while (current !== null) {
    const isFromAround = inherited({
      context: current.p,
      key
    }) === value;
    if (!isFromAround) {
      return;
    }

    const record = recordOf(current);
    if (record === reader) {
      record?.contextReads.set(key, value);
      reader = record?.place?.owner;
    }

    current = current.p;
  }
}

/**
 * Whether what a component read of the contexts around it is what it would
 * read in another place.
 *
 * @param options - The component's record, and the context of the place.
 */
export function readsSameContexts({ record, context }: {
  readonly record: ComponentRecord;
  readonly context: ComponentContext | null;
}) {
  return [...record.contextReads].every(([key, value]) => inherited({
    context,
    key
  }) === value);
}
