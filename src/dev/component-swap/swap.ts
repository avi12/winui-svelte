import { noteComponentState } from "#src/dev/runtime/swap-report.js";
import { holdNativeSyncs } from "#src/renderer/host/host.js";
import type { StateSource, SvelteInternals } from "./internals.ts";
import { claimPrevious, createRecord, forgetPrevious, joinOwner, locate } from "./records.ts";
import type { ComponentRecord, StateEntry } from "./records.ts";
import type { ComponentSite } from "./site-map.ts";
import { COMPONENT_SITES } from "./slot.ts";
import type { ComponentContext, ComponentSwap, MakingSite, StateSite } from "./slot.ts";
import { addKept, addState, findPrevious, initialiserScope, miscountedStates, stateKey, statementScope } from "./states.ts";
import type { Scope } from "./states.ts";
import path from "node:path";

/** A mount of one version of a component, which its patched `hmr.js` reports to. */
interface Mounting {
  /** The object that stands for the instance through all its versions. */
  readonly instance: object;

  /** The version being mounted. */
  readonly component: object;

  /** The wrapper's file. */
  readonly file: unknown;
}

// A source given to a new version, with the value it had.
interface HandedSource {
  readonly source: StateSource;
  readonly value: unknown;
}

// The outermost swap under way: the records its mounts made, and the sources
// they were given with the values those had.
interface Session {
  readonly records: ComponentRecord[];
  handed: HandedSource[];

  /** Lets the controls be brought in line with the tree: they are held until the swap ends. */
  readonly releaseSyncs: () => void;
}

function isSites(value: unknown): value is readonly ComponentSite[] {
  return Array.isArray(value);
}

function sitesOf(component: object) {
  const sites: unknown = Object.getOwnPropertyDescriptor(component, Symbol.for(COMPONENT_SITES))?.value;
  return isSites(sites) ? sites : [];
}

function isSource(value: unknown): value is StateSource {
  return typeof value === "object" && value !== null;
}

// One outcome for each component file, however many instances of it (the rows
// of a list) the swap mounted again.
function reportStates(records: readonly ComponentRecord[]) {
  for (const [file, instances] of Map.groupBy(records, record => record.file)) {
    const entries = instances.flatMap(({ states }) => [...states.values()].flat());
    const startedOver = new Map(instances.flatMap(instance => [...instance.startedOver]));
    noteComponentState({
      component: path.basename(file),
      kept: entries.filter(({ isKept }) => isKept).length,
      startedOver: [...startedOver].map(([name, reason]) => ({
        name,
        reason
      }))
    });
  }
}

/**
 * Carries a component's `$state` over a hot update. Svelte's hot module
 * replacement mounts the new version beside the one on screen; while it does,
 * a `$state` whose name and initialiser are unchanged gets the source (or
 * proxy) itself, not a copy, so a timer or a promise of the old version goes
 * on writing to what is on screen. The components written inside are mounted
 * again and find the state of the one that stood in the same place.
 *
 * What the old version's teardown (`onDestroy`, an effect's cleanup) writes to
 * a source it handed over is put back, so a save never shows it; a mutation
 * of a deep proxy (`items.length = 0`) in a teardown cannot be told from one
 * a timer makes, and stays. An effect that guards on a kept flag is cleaned
 * up but does not set itself up again, as the flag is kept; a state a class
 * field or a helper makes is kept only when the count for its label is equal
 * and its initialiser reads no parameter.
 *
 * @param internals - The Svelte runtime the components run on.
 * @returns The slot's functions, and `begin`, which `hmr.js` calls for each mount.
 */
export function createComponentSwap(svelte: SvelteInternals) {
  const recordsByContext = new WeakMap<ComponentContext, ComponentRecord>();
  const recordsByInstance = new WeakMap<object, ComponentRecord>();
  let session: Session | undefined;
  let entering: ComponentRecord | undefined;
  let scope: Scope | undefined;

  // The component whose script or markup runs now for the first time. In a
  // derived or an effect a kept source would count as one it depends on.
  function initialisingRecord() {
    const current = svelte.componentContext;
    const isInitialising = current !== null && !current.i && svelte.activeReaction === null;
    return isInitialising ? recordsByContext.get(current) : undefined;
  }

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

  // Notes the value a source had, should the version it is given to not stay.
  function handOver({ isProxy, value }: StateEntry) {
    const isHeldBySource = !isProxy && isSource(value);
    if (isHeldBySource) {
      session?.handed.push({
        source: value,
        value: value.v
      });
    }
  }

  function isStateOf<State>(value: unknown): value is State {
    return typeof value === "object" && value !== null;
  }

  function keep<State>({ create, ...site }: StateSite & { readonly create: () => State }) {
    const record = initialisingRecord();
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
      handOver(previous);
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
    const record = initialisingRecord();
    return record === undefined ? create() : runWithin({
      within: statementScope({
        record,
        ...site
      }),
      create
    });
  }

  function entered(current: ComponentContext) {
    const record = entering;
    entering = undefined;
    const component = current.function;
    const file: unknown = typeof component === "function" ? Object.getOwnPropertyDescriptor(component, svelte.fileSymbol)?.value : undefined;
    const isEntered = record !== undefined && record.file === file;
    if (isEntered) {
      recordsByContext.set(current, record);
    }
  }

  // Puts back what the script of a version that did not stay wrote to the
  // sources it was given; the version on screen reads the same ones.
  function restoreFrom(iFirst: number) {
    const handed = session?.handed.splice(iFirst) ?? [];
    svelte.untrack(() => {
      for (const { source, value } of handed.toReversed()) {
        if (source.v !== value) {
          svelte.set(source, value);
        }
      }
    });
  }

  function endSession() {
    for (const record of session?.records ?? []) {
      forgetPrevious(record);
    }

    session?.releaseSyncs();
    session = undefined;
  }

  /**
   * Called before a version of a component mounts.
   *
   * @param mounting - The instance, the version and the file.
   * @returns What to call as the mount goes on.
   */
  function begin({ instance, component, file: wrapperFile }: Mounting) {
    const file = String(wrapperFile);
    let replaced = recordsByInstance.get(instance);
    const isOutermost = replaced !== undefined && session === undefined;
    if (isOutermost) {
      session = {
        records: [],
        handed: [],
        releaseSyncs: holdNativeSyncs()
      };
      // A swap is one task: should its end never come, the controls must not stay as they were
      const held = session;
      queueMicrotask(() => held.releaseSyncs());
    }

    const iHanded = session?.handed.length ?? 0;
    const place = replaced === undefined ? locate({
      written: svelte.devStack,
      context: svelte.componentContext,
      effect: svelte.activeEffect,
      file,
      recordOf: current => recordsByContext.get(current)
    }) : replaced.place;
    const barred = new Set<string>();
    let settled: HandedSource[] = [];
    let record: ComponentRecord | undefined;

    // The version's effect holds on to these functions for as long as it
    // lives, so they let go of the versions here
    function settle() {
      entering = undefined;
      replaced = undefined;
      record = undefined;

      if (isOutermost) {
        endSession();
      }
    }

    return {
      /** Called inside the version's effect, right before the component's function. */
      enter() {
        restoreFrom(iHanded);
        const claimed = replaced === undefined && place !== undefined ? claimPrevious(place) : undefined;
        record = createRecord({
          file,
          sites: sitesOf(component),
          place,
          effect: svelte.activeEffect,
          previous: replaced ?? claimed,
          barred: new Set(barred)
        });
        session?.records.push(record);
        svelte.teardown(
          joinOwner({
          record,
          replaced
        })
        );
        entering = record;
      },
      /** Whether the version must mount once more, without some states it was given by order alone. */
      isRetryNeeded() {
        const miscounted = record?.previous === undefined ? [] : miscountedStates(record).filter(key => !barred.has(key));
        for (const key of miscounted) {
          barred.add(key);
        }

        return miscounted.length > 0;
      },
      /** Called when the version threw while mounting, once its effects are gone. */
      rollBack() {
        restoreFrom(iHanded);
        settle();
      },
      /**
       * Called when the version is on screen, right before the one before is
       * destroyed: notes what the handed sources hold now, as the old
       * version's teardown (`onDestroy`, an effect's cleanup) is about to
       * write to them, and the screen must not show that.
       */
      settling() {
        settled = (session?.handed.slice(iHanded) ?? []).map(({ source }) => ({
          source,
          value: source.v
        }));
      },
      /** Called when the version is on screen and the one before is gone. */
      commit() {
        svelte.untrack(() => {
          for (const { source, value } of settled.toReversed()) {
            if (source.v !== value) {
              svelte.set(source, value);
            }
          }
        });
        settled = [];

        if (record !== undefined) {
          recordsByInstance.set(instance, record);
        }

        const swapped = isOutermost ? session?.records ?? [] : [];
        reportStates(swapped.filter(({ isLive, previous }) => isLive && previous !== undefined));

        settle();
      }
    };
  }

  const slot: ComponentSwap = {
    entered,
    keep,
    within
  };
  return {
    slot,
    begin
  };
}
