import type { RenderedNode } from "./internals.ts";
import type { LiveProps } from "./moving/live-props.ts";
import type { RowRoots } from "./moving/row-roots.ts";
import { pairSites, siteKey } from "./site-map.ts";
import type { ComponentSite } from "./site-map.ts";
import type { ComponentContext } from "./slot.ts";

/** A `<svelte:boundary>`, as its effects know it. */
export interface Boundary {
  parent: Boundary | null;
}

/** A Svelte effect, as far as the swap reads it, and writes it to move a component. */
export interface Effect {
  parent: Effect | null;
  first: Effect | null;
  last: Effect | null;
  prev: Effect | null;
  next: Effect | null;

  /** Its kind and its state (`EffectFlags`). */
  f: number;
  ctx: ComponentContext | null;

  /** The `<svelte:boundary>` around it. */
  b: Boundary | null;
  readonly nodes: {
    start: RenderedNode | null;
    end: RenderedNode | null;
  } | null;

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

/** What stays of a component instance through its own versions and its parent's. */
export interface LiveChild {
  /** What its parent got when it was made: what it exports. */
  readonly exports: object;

  /** The source that holds the component's present version. */
  readonly current: object;
  readonly live: LiveProps;

  /** Tells the wrapper where its next version is to go. */
  readonly setAnchor: (anchor: RenderedNode) => void;

  /** The block effect its versions are mounted in; undefined until the first is. */
  block: Effect | undefined;

  /** The version on screen; undefined until the first is. */
  record: ComponentRecord | undefined;
}

/** One version of one component instance. */
export interface ComponentRecord {
  readonly file: string;

  /** The component's function. */
  readonly component: object;
  readonly sites: readonly ComponentSite[];
  readonly child: LiveChild;
  place: Place | undefined;

  /** The component's own context, once it is made. */
  context: ComponentContext | undefined;

  /** What it, or a component in it, read of the contexts around it. */
  readonly contextReads: Map<unknown, unknown>;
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
 * @param options - The component's file, sites, instance, place and effect, and the version before.
 */
export function createRecord({ file, component, sites, child, place, effect, previous, barred }: Pick<ComponentRecord, "file" | "component" | "sites" | "child" | "place" | "effect" | "previous" | "barred">) {
  const isMoved = previous !== undefined && !sameSites({
    first: previous.sites,
    second: sites
  });
  const record: ComponentRecord = {
    file,
    component,
    sites,
    child,
    place,
    context: undefined,
    contextReads: new Map(),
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
 * @param options - Where the child is being rendered, the rows of the lists, and the record of a context.
 * @returns The place; undefined for the root, and for a child whose writer is not known.
 */
export function locate({ written, context, effect, file, rows, recordOf }: Position & {
  readonly rows: RowRoots;
  readonly recordOf: (context: ComponentContext) => ComponentRecord | undefined;
}) {
  if (written === null) {
    return undefined;
  }

  let owner: ComponentRecord | undefined;
  for (let current = context; current !== null && owner === undefined; current = rows.contextAround(current)) {
    const record = recordOf(current);
    owner = record?.file === written.file ? record : undefined;
  }

  if (owner === undefined) {
    return undefined;
  }

  const keys: string[] = [];
  for (let current = effect; current !== null && current !== owner.effect; current = rows.effectAround(current)) {
    const key = current.winuiItemKey ?? rows.keyOf(current);
    if (key !== undefined) {
      keys.push(itemName(key));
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
 * The live component that stood at a place before this swap, once: a child of
 * the owner's version before or, where the owner is not the one that is
 * swapped (it wrote what is inside that one), its own child in the version
 * that goes.
 *
 * @param options - The place of the new child, and whether an effect is in a version that goes.
 */
export function claimPrevious({ place: { owner, site, rest }, isGoing }: {
  readonly place: Place;
  readonly isGoing: (effect: Effect | null) => boolean;
}) {
  const oldSite = owner.oldPlaces === undefined ? site : owner.oldPlaces.get(site);
  if (oldSite === undefined) {
    return undefined;
  }

  const { previous, claimed } = owner;
  const siblings = (previous ?? owner).children.get(
                     placeKey({
    site: oldSite,
    rest
  })
                   );
  const found = siblings?.find(child => (previous !== undefined || isGoing(child.effect)) && !claimed.has(child));
  if (found !== undefined) {
    claimed.add(found);
  }

  return found;
}

// Lists a record among its owner's children, at a position or last.
function enlist({ record, iSibling }: {
  readonly record: ComponentRecord;
  readonly iSibling: number | undefined;
}) {
  const { place } = record;
  if (place === undefined) {
    return;
  }

  const { owner: { children } } = place;
  const key = placeKey(place);
  const siblings = children.get(key) ?? [];
  children.set(key, siblings);
  siblings.splice(iSibling ?? siblings.length, 0, record);
}

// Takes a record off its owner's list, and gives its position there.
function delist(record: ComponentRecord) {
  const { place } = record;
  if (place === undefined) {
    return undefined;
  }

  const { owner: { children } } = place;
  const key = placeKey(place);
  const siblings = children.get(key) ?? [];
  const iRecord = siblings.indexOf(record);
  if (iRecord === -1) {
    return undefined;
  }

  siblings.splice(iRecord, 1);

  if (siblings.length === 0) {
    children.delete(key);
  }

  return iRecord;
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
  const siblings = place?.owner.children.get(placeKey(place)) ?? [];
  const iReplaced = replaced === undefined ? -1 : siblings.indexOf(replaced);
  enlist({
    record,
    iSibling: iReplaced === -1 ? undefined : iReplaced + 1
  });
  return () => {
    record.isLive = false;
    // The place it has now: it may have moved to another owner
    delist(record);
    forgetClaim(record);
  };
}

/**
 * Makes a live record the child of another owner.
 *
 * @param options - The record, its new place, and its position among the children there; last when absent.
 * @returns The place and the position it had, to move it back with.
 */
export function moveToOwner({ record, place, iSibling }: {
  readonly record: ComponentRecord;
  readonly place: Place | undefined;
  readonly iSibling: number | undefined;
}) {
  const before = {
    place: record.place,
    iSibling: delist(record)
  };
  record.place = place;

  enlist({
    record,
    iSibling
  });
  return before;
}

// Read when it is needed: a captured version before would never be freed.
function forgetClaim({ place, previous }: ComponentRecord) {
  if (previous !== undefined) {
    place?.owner.claimed.delete(previous);
  }
}

/**
 * Lets go of the version before, once the swap ended.
 *
 * @param record - A record the swap made.
 */
export function forgetPrevious(record: ComponentRecord) {
  forgetClaim(record);
  record.previous = undefined;
  record.oldPlaces = undefined;
  record.claimed.clear();
  record.startedOver.clear();
}
