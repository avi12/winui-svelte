import { errorOf } from "#src/vite/compile/diagnostics.js";
import type { installLiveNode } from "#src/vite/dev/live/node.js";
import { HELD_LIMIT_MILLISECONDS } from "#src/dev/kernel/protocol.js";
import { noticeHeld } from "#src/vite/dev/live/dependencies/held-notice.js";
import { holdNamed } from "#src/vite/dev/swap/change/held-packages.js";
import type { SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";
import type { ChangeOutcome } from "#src/vite/dev/swap/change/apply-change.js";
import type { InstallResult, InstallStart } from "#src/vite/dev/live/dependencies/install-messages.js";

/**
 * A thread's side of a change that every thread takes or none: it tells the
 * server how its part ended, with the part left undoable, and keeps it or
 * takes it back when the server has heard all the threads.
 */

/** What `createInstallSwap` takes. */
export interface InstallSwapOptions {
  /** Tells the server how this thread's part ended. */
  readonly send: (result: InstallResult) => void;
  /** Waited for the server's decision at most this long, then the change is kept. */
  readonly decisionLimitMilliseconds?: number;
}

/** What a thread does first in a change: it keeps the packages the server names, and learns where each one is now. */
export function beginInstall({ start, live, runner }: {
  readonly start: InstallStart | undefined;
  readonly live: Pick<ReturnType<typeof installLiveNode>, "followMoves">;
  readonly runner: SwappingModuleRunner;
}) {
  if (start === undefined) {
    return;
  }

  live.followMoves(start.moves);
  holdNamed(start.held);
  runner.holdLoaded();
}

/** Makes the thread's side of the changes the threads take together. */
export function createInstallSwap({ send, decisionLimitMilliseconds = HELD_LIMIT_MILLISECONDS }: InstallSwapOptions) {
  const waiting = new Map<number, (isCommitted: boolean) => void>();
  // The newest change whose start this thread has heard; a server numbers its changes upward, and a replacement continues the clock
  let newest = 0;
  return {
    /**
     * Runs a thread's part of a change; one that throws is told to the server
     * at once, so that the other threads go back without waiting for this one.
     */
    async attempt<TResult>({ transaction, take }: {
      /** Undefined for a change that is this thread's alone. */
      readonly transaction: number | undefined;
      readonly take: () => Promise<TResult>;
    }) {
      try {
        return await take();
      } catch (error) {
        if (transaction !== undefined) {
          send({
            transaction,
            isApplied: false,
            reason: errorOf(error).message
          });
        }

        throw error;
      }
    },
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

      // A newer change started while this part was taken: no decision of this one will come, and the newer one waits behind it
      if (transaction < newest) {
        decision.resolve(true);
      }

      const stopNotice = noticeHeld({
        waitingFor: `the server's decision on change ${transaction}`,
        limitMilliseconds: decisionLimitMilliseconds,
        onLimit: () => decision.resolve(true)
      });
      const isApplied = outcome === null || outcome.undoneBy === undefined;
      send({
        transaction,
        isApplied,
        ...outcome?.undoneBy !== undefined && {
          reason: outcome.undoneBy.message
        }
      });
      const isCommitted = await decision.promise;
      stopNotice();
      waiting.delete(transaction);

      if (isCommitted) {
        outcome?.settle?.commit();
      } else {
        await outcome?.settle?.undo();
      }

      return isCommitted;
    },
    /**
     * Keeps every change still waiting for a decision except `transaction`'s.
     * A server answers one change at a time, so a decision still awaited when
     * another change starts belongs to a server that is gone (a generation the
     * kernel replaced), and would hold every later change back until the limit.
     */
    supersede({ transaction }: { readonly transaction: number }) {
      newest = Math.max(newest, transaction);
      for (const [other, decide] of waiting) {
        if (other !== transaction) {
          decide(true);
        }
      }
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
