import type { ChangeOutcome } from "#src/vite/dev/swap/change/apply-change.js";
import type { InstallResult } from "#src/vite/dev/live/dependencies/install-messages.js";

/**
 * A thread's side of a change that every thread takes or none: it tells the
 * server how its part ended, with the part left undoable, and keeps it or
 * takes it back when the server has heard all the threads.
 */
const DECISION_LIMIT_MILLISECONDS = 60_000;

/** What `createInstallSwap` takes. */
export interface InstallSwapOptions {
  /** Tells the server how this thread's part ended. */
  readonly send: (result: InstallResult) => void;
  /** Waited for the server's decision at most this long, then the change is kept. */
  readonly decisionLimitMilliseconds?: number;
}

/** Makes the thread's side of the changes the threads take together. */
export function createInstallSwap({ send, decisionLimitMilliseconds = DECISION_LIMIT_MILLISECONDS }: InstallSwapOptions) {
  const waiting = new Map<number, (isCommitted: boolean) => void>();
  return {
    /**
     * Reports how a change ended and waits for the server's decision, then
     * keeps the change or takes it back.
     *
     * @returns Whether the change was kept.
     */
    async settle({ transaction, outcome }: {
      readonly transaction: number;
      /** What the thread did; null when nothing differed. */
      readonly outcome: ChangeOutcome | null;
    }) {
      const decision = Promise.withResolvers<boolean>();
      waiting.set(transaction, decision.resolve);
      const timer = setTimeout(() => decision.resolve(true), decisionLimitMilliseconds);
      const isApplied = outcome === null || outcome.undoneBy === undefined;
      send({
        transaction,
        isApplied,
        ...outcome?.undoneBy !== undefined && {
          reason: outcome.undoneBy.message
        }
      });
      const isCommitted = await decision.promise;
      clearTimeout(timer);
      waiting.delete(transaction);

      if (isCommitted) {
        outcome?.settle?.commit();
      } else {
        await outcome?.settle?.undo();
      }

      return isCommitted;
    },
    /** Takes the server's decision. */
    finish({ transaction, isCommitted }: {
      readonly transaction: number;
      readonly isCommitted: boolean;
    }) {
      waiting.get(transaction)?.(isCommitted);
    }
  };
}
