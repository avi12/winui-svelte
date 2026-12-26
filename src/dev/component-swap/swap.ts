import { noteContextRead } from "./moving/context-reads.ts";
import { restoreValues } from "./handed-sources.ts";
import type { HandedSource } from "./handed-sources.ts";
import type { SvelteInternals } from "./internals.ts";
import { createStateKeeper } from "./keeper.ts";
import { createLiveAccessors } from "./moving/live-accessors.ts";
import { plainProps } from "./moving/live-props.ts";
import { createRowRoots } from "./moving/row-roots.ts";
import { createUnwell } from "./moving/unwell.ts";
import { claimPrevious, createRecord, joinOwner, locate } from "./records.ts";
import type { ComponentRecord, LiveChild } from "./records.ts";
import { createSession } from "./session.ts";
import type { ComponentSite } from "./site-map.ts";
import { COMPONENT_SITES } from "./slot.ts";
import type { ComponentContext, ComponentSwap, Mounting, Rendering } from "./slot.ts";
import { miscountedStates } from "./states.ts";
import { createUpdates } from "./updates.ts";
import path from "node:path";

function isSites(value: unknown): value is readonly ComponentSite[] {
  return Array.isArray(value);
}

function sitesOf(component: object) {
  const sites: unknown = Object.getOwnPropertyDescriptor(component, Symbol.for(COMPONENT_SITES))?.value;
  return isSites(sites) ? sites : [];
}

/**
 * Carries a component's `$state` over a hot update. Svelte's hot module
 * replacement mounts the new version beside the one on screen; while it does,
 * a `$state` whose name and initialiser are unchanged gets the source (or
 * proxy) itself, not a copy, so a timer or a promise of the old version goes
 * on writing to what is on screen. The components written inside are moved
 * under the new version as they are (`moves.ts`), so an open flyout stays open;
 * one that cannot move, as a context it read is another one, is made again and
 * finds the state of the one that stood in the same place.
 *
 * What the old version's teardown (`onDestroy`, an effect's cleanup) writes to
 * a source it handed over is put back, so a save never shows it; a mutation
 * of a deep proxy (`items.length = 0`) in a teardown cannot be told from one
 * a timer makes, and stays. An effect that guards on a kept flag is cleaned
 * up but does not set itself up again, as the flag is kept; a state a class
 * field or a helper makes is kept only when the count for its label is equal
 * and its initialiser reads no parameter.
 *
 * @param options - The Svelte runtime the components run on, and whether the components in a saved one move or are made again with their state.
 * @returns The slot's functions, and what `hmr.js` calls: `update` for each version that arrives, `render` for each component, `begin` for each mount.
 */
export function createComponentSwap({ svelte, isMoving }: {
  readonly svelte: SvelteInternals;
  readonly isMoving: boolean;
}) {
  const recordsByContext = new WeakMap<ComponentContext, ComponentRecord>();
  const rows = createRowRoots(svelte);
  const unwell = createUnwell(rows.effectAround);
  const accessors = createLiveAccessors({
    svelte,
    placeRows: rows.placeRows
  });
  const update = createUpdates({
    svelte,
    isRetry: unwell.isRetry
  });
  let session: ReturnType<typeof createSession> | undefined;
  let entering: ComponentRecord | undefined;

  // The component whose script or markup runs now for the first time. In a
  // derived or an effect a kept source would count as one it depends on.
  function initialisingRecord() {
    const current = svelte.componentContext;
    const isInitialising = current !== null && !current.i && svelte.activeReaction === null;
    return isInitialising ? recordsByContext.get(current) : undefined;
  }

  const { keep, within } = createStateKeeper({
    svelte,
    recordNow: initialisingRecord,
    handOver(source) {
      session?.handOver(source);
    }
  });

  function entered(current: ComponentContext) {
    rows.entered(current);
    const record = entering;
    entering = undefined;
    const component = current.function;
    const file: unknown = typeof component === "function" ? Object.getOwnPropertyDescriptor(component, svelte.fileSymbol)?.value : undefined;
    const isEntered = record !== undefined && record.file === file;
    if (isEntered) {
      record.context = current;
      recordsByContext.set(current, record);
    }
  }

  function placeNow(file: string) {
    return locate({
      written: svelte.devStack,
      context: svelte.componentContext,
      effect: svelte.activeEffect,
      file,
      rows,
      recordOf: context => recordsByContext.get(context)
    });
  }

  // The live component that goes on where the new version renders one, if it can.
  function moveHere({ file: wrapperFile, current, anchor, props }: Rendering) {
    const parent = svelte.activeEffect;
    const swapping = isMoving ? session : undefined;
    const place = swapping && placeNow(String(wrapperFile));
    const record = place && claimPrevious({
      place,
      isGoing: effect => swapping?.isGoing(effect) === true
    });
    const block = record?.child.block;
    const isFound = swapping !== undefined && parent !== null && record !== undefined && block !== undefined;
    if (!isFound) {
      return undefined;
    }

    const { moves } = swapping;
    const context = svelte.componentContext;
    const canMove = !unwell.isBroken(record.child) && moves.canMove({
      record,
      current,
      props,
      context
    });
    if (!canMove) {
      // Its state is there for the mount to take
      place?.owner.claimed.delete(record);
      return undefined;
    }

    moves.claim({
      record,
      block,
      parent,
      anchor,
      context,
      written: svelte.devStack,
      place,
      props
    });
    return record.child;
  }

  /**
   * Called before a component is made.
   *
   * @param rendering - The component, where it goes and its props.
   * @returns The instance: a live one (its `exports` are not those given), which moves here, or a new one, to be made with its `live.props`.
   */
  function render(rendering: Rendering) {
    const { current, exports, props, setAnchor } = rendering;
    const child: LiveChild = moveHere(rendering) ?? {
      exports,
      current,
      live: isMoving ? accessors.propsOf(props) : plainProps(props),
      setAnchor,
      block: undefined,
      record: undefined
    };
    return child;
  }

  /**
   * Called before a version of a component mounts.
   *
   * @param mounting - The instance, the version and the file.
   * @returns What to call as the mount goes on.
   */
  function begin({ component, file: wrapperFile, child }: Mounting) {
    const file = String(wrapperFile);
    const block = svelte.activeEffect;
    if (block !== null) {
      child.block = block;
      unwell.host({
        effect: block,
        child
      });
    }

    let replaced = child.record;
    const isOutermost = replaced !== undefined && session === undefined;
    if (isOutermost) {
      session = createSession({
        svelte,
        rows,
        unwell
      });
    }

    const mark = session?.mark();
    session?.replace(replaced?.effect ?? null);
    const place = replaced === undefined ? placeNow(file) : replaced.place;
    const barred = new Set<string>();
    let settled: readonly HandedSource[] = [];
    let record: ComponentRecord | undefined;

    function takeBack() {
      if (mark !== undefined) {
        session?.takeBack(mark);
      }
    }

    // A part of the old version that throws now must not hide why the new one did not stay
    function undoMoves() {
      try {
        if (mark !== undefined) {
          session?.undoMoves(mark);
        }
      } catch (error) {
        process.emitWarning(`winui-svelte: ${path.basename(file)} went back to the version on screen, and a part of it could not render again: ${String(error)}`);
      }
    }

    // The version's effect holds on to these functions for as long as it
    // lives, so they let go of the versions here
    function close() {
      entering = undefined;
      replaced = undefined;
      record = undefined;

      if (isOutermost) {
        const ended = session;
        // First: a control that refuses its place must not make the next save part of this swap
        session = undefined;
        ended?.end();
      }
    }

    return {
      /** Called inside the version's effect, right before the component's function. */
      enter() {
        takeBack();
        const claimed = replaced === undefined && place !== undefined ? claimPrevious({
          place,
          isGoing: effect => session?.isGoing(effect) === true
        }) : undefined;
        record = createRecord({
          file,
          component,
          sites: sitesOf(component),
          child,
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
      /**
       * Called when the version mounted beside the one before: moves the live
       * components it renders under it.
       *
       * @returns What was thrown, with everything moved back; null when the version can stay.
       */
      settle() {
        if (replaced === undefined) {
          return null;
        }

        try {
          session?.moves.settle();
          return null;
        } catch (error) {
          undoMoves();
          return error ?? new Error(`${path.basename(file)} threw nothing that says why`);
        }
      },
      /** Called when the version threw while mounting, once its effects are gone. */
      rollBack() {
        unwell.failedToMount({
          child,
          component
        });
        takeBack();

        if (mark !== undefined) {
          session?.keepReplaced(mark);
        }

        close();
      },
      /**
       * Called when the version is on screen, right before the one before is
       * destroyed: notes what the handed sources hold now, as the old
       * version's teardown (`onDestroy`, an effect's cleanup) is about to
       * write to them, and the screen must not show that.
       */
      settling() {
        settled = mark === undefined ? [] : session?.valuesSince(mark) ?? [];
      },
      /** Called when the version is on screen and the one before is gone. */
      commit() {
        try {
          if (isOutermost) {
            session?.moves.finish();
          }

          restoreValues({
            svelte,
            handed: settled
          });
          settled = [];
        } finally {
          if (record !== undefined) {
            child.record = record;
            unwell.mounted(child);
          }

          if (isOutermost) {
            session?.report();
          }

          close();
        }
      }
    };
  }

  const slot: ComponentSwap = {
    entered,
    readContexts({ context, keys }) {
      for (const key of keys) {
        noteContextRead({
          context,
          key,
          recordOf: around => recordsByContext.get(around)
        });
      }
    },
    threw(effect) {
      // What throws during a save is taken back with it
      if (session === undefined) {
        unwell.threw(effect);
      }
    },
    leaving: branch => session?.moves.leave(branch),
    bindable: accessors.bindable,
    keep,
    within
  };
  return {
    slot,
    begin,
    render,
    update
  };
}
