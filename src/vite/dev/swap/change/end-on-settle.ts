import type { ChangeOutcome } from "./apply-change.ts";

/**
 * A change left undoable (`ChangeOutcome.settle`) keeps its thread's updates
 * waiting; this has `end` run once the change was kept or taken back.
 */
export function endOnSettle({ outcome, end }: {
  readonly outcome: ChangeOutcome;
  readonly end: () => void;
}) {
  const { settle } = outcome;
  if (settle === undefined) {
    return outcome;
  }

  return {
    ...outcome,
    settle: {
      commit() {
        settle.commit();
        end();
      },
      async undo() {
        await settle.undo();
        end();
      }
    }
  } satisfies ChangeOutcome;
}
