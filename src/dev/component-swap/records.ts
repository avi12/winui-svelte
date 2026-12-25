import { pairSites, siteKey } from "./site-map.ts";
import type { ComponentSite } from "./site-map.ts";
import type { ComponentContext } from "./slot.ts";

/** A Svelte effect, as far as the swap reads it. */
export interface Effect {
  readonly parent: Effect | null;

  /** The key of the `{#each}` item the effect renders, which the patched `each.js` writes. */
  readonly winuiItemKey?: unknown;
}

/** A component as a template writes it: what Svelte notes while it renders one. */
export interface Written {
  readonly file?: unknown;
  readonly line?: unknown;
  readonly column?: unknown;
}

/** Where a component is being rendered from. */
interface Position {
  /** The written component Svelte is rendering; null for the root. */
  readonly written: Written | null;
  readonly context: ComponentContext | null;
  readonly effect: Effect | null;

  /** The file of the component being rendered. */
  readonly file: string;
}

/** One state a component's script made, under the name the next version looks it up by. */
export interface StateEntry {
  readonly key: string;

  /** The name the state is reported by. */
  readonly name: string;
  readonly signature: string;
  readonly isProxy: boolean;

  /** Whether a function or a class made it, so that it is known by order alone. */
  readonly isHelper: boolean;
  readonly isKept: boolean;

  /** What the initialiser itself made, in order. */
  readonly inner: StateEntry[];
  value: unknown;
}

/** Which component an instance is a child of, and what tells it from its siblings. */
export interface Place {
  readonly owner: ComponentRecord;

  /** The site in the owner's file (`siteKey`). */
  readonly site: string;

  /** The keys of the `{#each}` items around it, and the child's file. */
  readonly rest: string;
}

/** One version of one component instance. */
export interface ComponentRecord {
  readonly file: string;
  readonly sites: readonly ComponentSite[];
  readonly place: Place | undefined;
  readonly effect: Effect | null;
  readonly states: Map<string, StateEntry[]>;

  /** The live components written in this one, by site, item keys and file. */
  readonly children: Map<string, ComponentRecord[]>;

  /** States of the version before that started over, with the reason. */
  readonly startedOver: Map<string, string>;

  /** The version this one takes its state from, while the swap lasts. */
  previous: ComponentRecord | undefined;

  /** The old place of each site, while the swap lasts and when the sites changed. */
  oldPlaces: ReadonlyMap<string, string> | undefined;

  /** The old children whose state a new one took. */
  readonly claimed: Set<ComponentRecord>;

  /** The states an earlier attempt of this mount showed cannot be told apart. */
  readonly barred: ReadonlySet<string>;

  /** Whether the instance is still rendered. */
  isLive: boolean;
}

const SEPARATOR = "|";
const itemIds = new WeakMap<object, number>();
let lastItemId = 0;

// An item keyed by an object is told by the object itself.
function itemName(key: unknown) {
  const isObject = typeof key === "object" && key !== null;
  if (!isObject) {
    return `${typeof key} ${String(key)}`;
  }

  const known = itemIds.get(key);
  if (known !== undefined) {
    return `object ${known}`;
  }

  lastItemId += 1;
  itemIds.set(key, lastItemId);
  return `object ${lastItemId}`;
}

function sameSites({ first, second }: {
  readonly first: readonly ComponentSite[];
  readonly second: readonly ComponentSite[];
}) {
  const isSameLength = first.length === second.length;
  return first === second || isSameLength && first.every((site, i) => site.every((part, iPart) => part === second[i]?.[iPart]));
}

/**
 * A new record of a component, which takes its state from `previous`.
 *
 * @param options - The component's file, sites, place and effect, and the version before.
 */
export function createRecord({ file, sites, place, effect, previous, barred }: Pick<ComponentRecord, "file" | "sites" | "place" | "effect" | "previous" | "barred">) {
  const isMoved = previous !== undefined && !sameSites({
    first: previous.sites,
    second: sites
  });
  const record: ComponentRecord = {
    file,
    sites,
    place,
    effect,
    states: new Map(),
    children: new Map(),
    startedOver: new Map(),
    previous,
    oldPlaces: isMoved ? pairSites({
      before: previous.sites,
      after: sites
    }) : undefined,
    claimed: new Set(),
    barred,
    isLive: true
  };
  return record;
}

/**
 * Finds which component a child is written in, and where in it: the nearest
 * component around it whose file is the one the child is written in, so a
 * child in a snippet belongs to the component that wrote the snippet.
 *
 * @param options - Where the child is being rendered, and the record of a context.
 * @returns The place; undefined for the root, and for a child whose writer is not known.
 */
export function locate({ written, context, effect, file, recordOf }: Position & {
  readonly recordOf: (context: ComponentContext) => ComponentRecord | undefined;
}) {
  if (written === null) {
    return undefined;
  }

  let owner: ComponentRecord | undefined;
  for (let current = context; current !== null && owner === undefined; current = current.p) {
    const record = recordOf(current);
    owner = record?.file === written.file ? record : undefined;
  }

  if (owner === undefined) {
    return undefined;
  }

  const keys: string[] = [];
  for (let current = effect; current !== null && current !== owner.effect; current = current.parent) {
    if (current.winuiItemKey !== undefined) {
      keys.push(itemName(current.winuiItemKey));
    }
  }

  const place: Place = {
    owner,
    site: siteKey([Number(written.line), Number(written.column)]),
    rest: [...keys, file].join(SEPARATOR)
  };
  return place;
}

function placeKey({ site, rest }: {
  readonly site: string;
  readonly rest: string;
}) {
  return site + SEPARATOR + rest;
}

/**
 * The child of the owner's version before that stood at a place, once.
 *
 * @param place - The place of the new child.
 */
export function claimPrevious({ owner, site, rest }: Place) {
  const oldSite = owner.oldPlaces === undefined ? site : owner.oldPlaces.get(site);
  if (oldSite === undefined) {
    return undefined;
  }

  const siblings = owner.previous?.children.get(
                     placeKey({
    site: oldSite,
    rest
  })
                   );
  const found = siblings?.find(child => !owner.claimed.has(child));
  if (found !== undefined) {
    owner.claimed.add(found);
  }

  return found;
}

/**
 * Lists a record among its owner's children, right after the version it
 * replaces, so children that look the same keep their order.
 *
 * @param options - The record, and the instance's version before.
 * @returns A function that takes it off the list, and gives back what it claimed.
 */
export function joinOwner({ record, replaced }: {
  readonly record: ComponentRecord;
  readonly replaced: ComponentRecord | undefined;
}) {
  const { place } = record;
  if (place === undefined) {
    return () => {
      record.isLive = false;
    };
  }

  const { owner } = place;
  const key = placeKey(place);
  const siblings = owner.children.get(key) ?? [];
  owner.children.set(key, siblings);
  const iReplaced = replaced === undefined ? -1 : siblings.indexOf(replaced);
  siblings.splice(iReplaced === -1 ? siblings.length : iReplaced + 1, 0, record);
  return () => {
    record.isLive = false;
    const iRecord = siblings.indexOf(record);
    if (iRecord !== -1) {
      siblings.splice(iRecord, 1);
    }

    const isLast = siblings.length === 0 && owner.children.get(key) === siblings;
    if (isLast) {
      owner.children.delete(key);
    }

    // Read now, not when it joined: a captured version before would never be freed
    if (record.previous !== undefined) {
      owner.claimed.delete(record.previous);
    }
  };
}

/**
 * Lets go of the version before, once the swap ended.
 *
 * @param record - A record the swap made.
 */
export function forgetPrevious(record: ComponentRecord) {
  record.previous = undefined;
  record.oldPlaces = undefined;
  record.claimed.clear();
  record.startedOver.clear();
}
