import { isSource } from "./handed-sources.ts";
import type { StateSource, SvelteInternals } from "./internals.ts";
import type { ComponentRecord, StateEntry } from "./records.ts";
import type { MakingSite, StateSite } from "./slot.ts";
import { addKept, addState, findPrevious, initialiserScope, stateKey, statementScope } from "./states.ts";
import type { Scope } from "./states.ts";

function isStateOf<State>(value: unknown): value is State {
  return typeof value === "object" && value !== null;
}

/**
 * Gives the `$state`s of a component that is being made the ones its version
 * before had.
 *
 * @param options - The Svelte runtime, the record of the component whose script or markup runs now for the first time, and what is told of each source a new version is given.
 * @returns What compiled code calls for a `$state`, and for a statement that may make some.
 */
export function createStateKeeper({ svelte, recordNow, handOver }: {
  readonly svelte: SvelteInternals;
  readonly recordNow: () => ComponentRecord | undefined;
  readonly handOver: (source: StateSource) => void;
}) {
  let scope: Scope | undefined;

  function runWithin<Made>({ within, create }: { readonly within: Scope; readonly create: () => Made }) {
    const outer = scope;
    scope = within;
    try {
      return create();
    } finally {
      scope = outer;
    }
  }

  // The kept value, as the new version holds it: a variable that is assigned
  // for the first time in this version needs a source around its proxy.
  function valueFor({ entry, isProxy }: { readonly entry: StateEntry; readonly isProxy: boolean }) {
    if (entry.isProxy === isProxy) {
      return entry.value;
    }

    const { value } = entry;
    const isUnwrapped = isProxy && isSource(value);
    return isUnwrapped ? value.v : svelte.source(value);
  }

  function keep<State>({ create, ...site }: StateSite & { readonly create: () => State }) {
    const record = recordNow();
    if (record === undefined) {
      return create();
    }

    const outer = scope?.record === record ? scope : undefined;
    const previous = findPrevious({
      record,
      site,
      scope: outer
    });
    const value = previous === undefined ? undefined : valueFor({
      entry: previous,
      isProxy: site.isProxy === true
    });
    // A primitive that is never assigned is not state; it is what the initialiser says
    const isCarried = previous !== undefined && isStateOf<State>(value);
    if (isCarried) {
      const { isProxy, value: before } = previous;
      const isHeldBySource = !isProxy && isSource(before);
      if (isHeldBySource) {
        handOver(before);
      }

      addKept({
        record,
        entry: {
          ...previous,
          isProxy: site.isProxy === true,
          value
        },
        inner: outer?.inner
      });
      return value;
    }

    const entry: StateEntry = {
      key: stateKey({
        site,
        scope: outer
      }),
      name: site.label,
      signature: site.signature,
      isProxy: site.isProxy === true,
      isHelper: site.helper !== undefined,
      isKept: false,
      inner: [],
      value: undefined
    };
    addState({
      record,
      entry,
      inner: outer?.inner
    });
    const made = runWithin({
      within: initialiserScope({
        record,
        entry,
        outer
      }),
      create
    });
    entry.value = made;
    return made;
  }

  function within<Made>({ create, ...site }: MakingSite & { readonly create: () => Made }) {
    const record = recordNow();
    return record === undefined ? create() : runWithin({
      within: statementScope({
        record,
        ...site
      }),
      create
    });
  }

  return {
    keep,
    within
  };
}
