import { holdNativeSyncs } from "#src/renderer/host/host.js";
import { noteValues, restoreValues } from "./handed-sources.ts";
import type { HandedSource } from "./handed-sources.ts";
import type { StateSource, SvelteInternals } from "./internals.ts";
import { createMoves } from "./moving/moves.ts";
import type { MovesMark } from "./moving/moves.ts";
import { forgetPrevious } from "./records.ts";
import type { Unwell } from "./moving/unwell.ts";
import type { RowRoots } from "./moving/row-roots.ts";
import type { ComponentRecord, Effect } from "./records.ts";
import { reportStates } from "./report.ts";

/** Where a swap is as a version starts to mount, to undo what came after. */
interface SessionMark {
  readonly handed: number;
  readonly moves: MovesMark;
  readonly outgoing: number;
}

/**
 * The swap of one saved component, with those that are made in it: the
 * records its mounts make, the sources they are given with the values those
 * had, and the components that move. The controls are brought in line with the
 * tree when it ends.
 *
 * @param options - The Svelte runtime, the rows of the lists, and whether an effect is the one a component's versions are mounted in.
 */
export function createSession({ svelte, rows, unwell }: {
  readonly svelte: SvelteInternals;
  readonly rows: RowRoots;
  readonly unwell: Unwell;
}) {
  const records: ComponentRecord[] = [];
  const handed: HandedSource[] = [];
  const moves = createMoves({
    svelte,
    rows,
    unwell
  });
  const releaseSyncs = holdNativeSyncs();
  // A swap is one task: should its end never come, the controls must not stay as they were
  queueMicrotask(releaseSyncs);
  let outgoing: readonly Effect[] = [];
  return {
    records,
    moves,
    /** Notes a version that goes: of the saved component, or of one in it saved with it. */
    replace(effect: Effect | null) {
      outgoing = effect === null ? outgoing : [...outgoing, effect];
    },
    /** Whether an effect is in a version that goes, or in content that another takes the place of. */
    isGoing(effect: Effect | null) {
      for (let current = effect; current !== null; current = rows.effectAround(current)) {
        const isOutgoing = outgoing.includes(current) || moves.isReplaced(current);
        if (isOutgoing) {
          return true;
        }
      }

      return false;
    },
    /** Notes the value a source has, should the version it is given to not stay. */
    handOver(source: StateSource) {
      handed.push({
        source,
        value: source.v
      });
    },
    /** Where the swap is now. */
    mark() {
      const mark: SessionMark = {
        handed: handed.length,
        moves: moves.mark(),
        outgoing: outgoing.length
      };
      return mark;
    },
    /** The sources given since a mark, with the values they have now. */
    valuesSince: ({ handed: count }: SessionMark) => noteValues(handed.slice(count)),
    /**
     * Takes back what a version that did not stay, or mounts once more, had:
     * what its script wrote to the sources it was given, which the version on
     * screen reads too, and the live components it was to show.
     */
    takeBack(mark: SessionMark) {
      restoreValues({
        svelte,
        handed: handed.splice(mark.handed)
      });
      moves.dropClaims(mark.moves);
    },
    /** A version that was to go stays: what is live in it is not to be taken. */
    keepReplaced(mark: SessionMark) {
      outgoing = outgoing.slice(0, mark.outgoing);
    },
    /** Moves the live components back to the version on screen, which stays. */
    undoMoves(mark: SessionMark) {
      // What the old version renders again takes nothing from what is live
      outgoing = outgoing.slice(0, mark.outgoing);
      moves.undo(mark.moves);
    },
    /** Tells the swap report what the swap kept. */
    report() {
      reportStates({
        swapped: records.filter(({ isLive, previous }) => isLive && previous !== undefined),
        moved: moves.moved
      });
    },
    /** The swap ended, either way. */
    end() {
      for (const record of records) {
        forgetPrevious(record);
      }

      moves.end();
      releaseSyncs();
    }
  };
}
