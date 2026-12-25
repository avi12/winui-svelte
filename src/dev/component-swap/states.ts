import type { ComponentRecord, StateEntry } from "./records.ts";
import type { MakingSite, StateSite } from "./slot.ts";

/** Why a state of the version before was not carried over. */
const StartOver = {
  INITIALISER: "its initialiser changed",
  PARAMETER: "its initialiser reads a parameter, a local or this",
  UNPLACED: "no named statement of the component's script made it",
  AMBIGUOUS: "several are made with parameters, so which is which is not known",
  COUNT: "the component makes another number of them"
} as const;

/** What runs while states are made: a statement of the script, or another state's initialiser. */
export interface Scope {
  readonly record: ComponentRecord;
  readonly name: string;
  readonly hasParameters: boolean;

  /** The states the initialiser made; absent for a statement. */
  readonly inner?: StateEntry[];
}

/** The scope of a statement of a component's script. */
export function statementScope({ record, statement, hasParameters = false }: Omit<MakingSite, "create"> & {
  readonly record: ComponentRecord;
}) {
  const scope: Scope = {
    record,
    name: statement,
    hasParameters
  };
  return scope;
}

/** The scope of a state's initialiser, for the states made inside it. */
export function initialiserScope({ record, entry, outer }: {
  readonly record: ComponentRecord;
  readonly entry: StateEntry;
  readonly outer: Scope | undefined;
}) {
  const scope: Scope = {
    record,
    name: `${entry.key} ${entry.signature}`,
    hasParameters: outer?.hasParameters === true,
    inner: entry.inner
  };
  return scope;
}

/** The name a state is looked up by: the variable's, or the statement, module and label of one a helper made. */
export function stateKey({ site, scope }: {
  readonly site: StateSite;
  readonly scope: Scope | undefined;
}) {
  return site.helper === undefined ? site.label : [scope?.name, site.helper, site.label].join("\n");
}

function previousStates({ record, key }: {
  readonly record: ComponentRecord;
  readonly key: string;
}) {
  return record.previous?.states.get(key) ?? [];
}

// The reason not to give a state the value of `before`, if there is one.
function startOverReason({ site, scope, before, count, isBarred }: {
  readonly site: StateSite;
  readonly scope: Scope | undefined;
  readonly before: StateEntry | undefined;

  /** How many states of this key the version before made. */
  readonly count: number;
  readonly isBarred: boolean;
}) {
  const isHelper = site.helper !== undefined;
  if (isHelper && scope === undefined) {
    return StartOver.UNPLACED;
  }

  if (isHelper && site.isParameterised === true) {
    return StartOver.PARAMETER;
  }

  const isDistinct = site.hasParameters === true || scope?.hasParameters === true;
  const isAmbiguous = isHelper && isDistinct && count > 1;
  if (isAmbiguous) {
    return StartOver.AMBIGUOUS;
  }

  if (isBarred) {
    return StartOver.COUNT;
  }

  return before?.signature === site.signature ? undefined : StartOver.INITIALISER;
}

/**
 * The state of the version before a site may take over, by its name and, for
 * several of one name, its order. A state that starts over is noted.
 *
 * @param options - The new version's record, the site, and what is being run.
 */
export function findPrevious({ record, site, scope }: {
  readonly record: ComponentRecord;
  readonly site: StateSite;
  readonly scope: Scope | undefined;
}) {
  const key = stateKey({
    site,
    scope
  });
  const siblings = previousStates({
    record,
    key
  });
  const before = siblings[record.states.get(key)?.length ?? 0];
  const reason = startOverReason({
    site,
    scope,
    before,
    count: siblings.length,
    isBarred: record.barred.has(key)
  });
  if (reason === undefined) {
    return before;
  }

  const isKnown = before !== undefined || hasStateNamed({
    record: record.previous,
    name: site.label
  });
  if (isKnown) {
    record.startedOver.set(site.label, reason);
  }

  return undefined;
}

function hasStateNamed({ record, name }: {
  readonly record: ComponentRecord | undefined;
  readonly name: string;
}) {
  return [...record?.states.values() ?? []].some(entries => entries.some(entry => entry.name === name));
}

/**
 * Lists a state under its name, and with the initialiser it was made in.
 *
 * @param options - The record, the state, and the states of the initialiser around it.
 */
export function addState({ record, entry, inner }: {
  readonly record: ComponentRecord;
  readonly entry: StateEntry;
  readonly inner: StateEntry[] | undefined;
}) {
  const entries = record.states.get(entry.key) ?? [];
  record.states.set(entry.key, entries);
  entries.push(entry);
  inner?.push(entry);
}

/**
 * Carries over the states an unchanged initialiser had made: it does not run
 * again, and the next version must still find and count them.
 *
 * @param options - The new record, the kept state, and the states of the initialiser around it.
 */
export function addKept({ record, entry, inner }: {
  readonly record: ComponentRecord;
  readonly entry: StateEntry;
  readonly inner: StateEntry[] | undefined;
}) {
  const kept: StateEntry = {
    ...entry,
    isKept: true,
    inner: []
  };
  addState({
    record,
    entry: kept,
    inner
  });
  for (const made of entry.inner) {
    addKept({
      record,
      entry: made,
      inner: kept.inner
    });
  }

  return kept;
}

/**
 * The names of helper states of which the new version made another number than
 * the one before: their order no longer says which is which.
 *
 * @param record - The new version's record, once its script and markup ran.
 */
export function miscountedStates(record: ComponentRecord) {
  return [...record.states].filter(([key, entries]) => {
    const isKept = entries.some(entry => entry.isHelper && entry.isKept);
    const count = previousStates({
      record,
      key
    }).length;
    return isKept && entries.length !== count;
  }).map(([key]) => key);
}
