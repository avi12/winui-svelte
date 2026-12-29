import { finishMessage, resultOf, startMessage } from "./install-messages.ts";
import { HELD_LIMIT_MILLISECONDS } from "#src/dev/kernel/protocol.js";
import { noticeHeld } from "./held-notice.ts";
import type { InstallResult, InstallStart } from "./install-messages.ts";

/**
 * A change of the package that every thread takes, or none: the server tells
 * each thread to apply it and keep it undoable, collects how each part ended,
 * and tells them all to keep it or to take it back. A thread that never
 * answers (one that is older than this, or gone) is not waited for beyond
 * `HELD_LIMIT_MILLISECONDS`, and its silence is no failure.
 */
// A transaction's number is the thread's key to the decision on it. A server that replaces another (a generation the kernel
// started) must not number from 1 again, or a thread would take its decision for one of the server before it: the numbers
// start at the clock, which leaves each millisecond room for this many transactions
const NUMBERS_PER_MILLISECOND = 1000;
const MILLISECONDS_PER_SECOND = 1000;

/** What a transaction ended with. */
interface InstallOutcome {
  readonly isCommitted: boolean;
  /** Why each part that did not take the change did not. */
  readonly failures: readonly string[];
}

/** What `createInstallTransaction` takes. */
export interface InstallTransactionOptions {
  /** Sends a message to every thread. */
  readonly post: (message: object) => void;
  /** How many threads are connected now. */
  readonly expected: () => number;
  /** What the threads are told of the packages as a change starts. */
  readonly packages?: () => Pick<InstallStart, "moves" | "held">;
  readonly answerLimitMilliseconds?: number;
}

/** Makes the coordinator of the changes the threads take together. */
export function createInstallTransaction({
 post, expected, packages = () => ({
  moves: [],
  held: []
}), answerLimitMilliseconds = HELD_LIMIT_MILLISECONDS 
}: InstallTransactionOptions) {
  let counter = Date.now() * NUMBERS_PER_MILLISECOND;
  let queue: Promise<unknown> = Promise.resolve();
  // The holds in force, by when each began; one that outlasts the limit is dropped, so a hold nobody releases never stops the changes
  const holds = new Set<symbol>();
  const heldSince = new Map<symbol, number>();
  let released: (() => void)[] = [];
  const collecting = new Map<number, (result: InstallResult) => void>();

  function wakeWaiting() {
    const waiting = released;
    released = [];
    for (const resolve of waiting) {
      resolve();
    }
  }

  function dropExpiredHolds() {
    for (const [hold, since] of heldSince) {
      const isExpired = Date.now() - since >= answerLimitMilliseconds;
      if (isExpired) {
        process.stderr.write(`[winui] dropped the hold of an install (held since ${new Date(since).toISOString()}, over ${answerLimitMilliseconds / MILLISECONDS_PER_SECOND} s): the changes go on without it\n`);
        holds.delete(hold);
        heldSince.delete(hold);
      }
    }
  }

  async function untilReleased() {
    while (holds.size > 0) {
      const timer = setTimeout(() => {
        dropExpiredHolds();
        wakeWaiting();
      }, answerLimitMilliseconds);
      timer.unref();
      await new Promise<void>(resolve => released.push(resolve));
      clearTimeout(timer);
    }
  }

  async function run() {
    await untilReleased();
    const count = expected();
    if (count === 0) {
      return {
        isCommitted: true,
        failures: []
      } satisfies InstallOutcome;
    }

    counter += 1;
    const transaction = counter;
    const results: InstallResult[] = [];
    const answered = Promise.withResolvers<void>();
    collecting.set(transaction, result => {
      results.push(result);

      if (results.length >= count) {
        answered.resolve();
      }
    });
    post(
      startMessage({
      transaction,
      ...packages()
    })
    );
    const stopNotice = noticeHeld({
      waitingFor: `${count} thread(s) to answer change ${transaction}`,
      limitMilliseconds: answerLimitMilliseconds,
      onLimit: answered.resolve
    });
    await answered.promise;
    stopNotice();
    collecting.delete(transaction);
    const failures = results.flatMap(result => result.isApplied ? [] : [result.reason ?? "a thread could not take the change"]);
    const isCommitted = failures.length === 0;
    post(
      finishMessage({
      transaction,
      isCommitted
    })
    );
    return {
      isCommitted,
      failures
    } satisfies InstallOutcome;
  }

  return {
    /** Has every thread take what the server answers differently now, after any change already under way; resolves with how it ended. */
    apply() {
      const next = queue.then(run);
      queue = next.catch(() => undefined);
      return next;
    },
    /** Takes what a thread sent (the data of its `INSTALL_RESULT`). */
    take(data: unknown) {
      const result = resultOf(data);
      if (result !== undefined) {
        collecting.get(result.transaction)?.(result);
      }
    },
    /** Holds every change back until the returned function is called, as while an install is under way. */
    hold() {
      const hold = Symbol("install hold");
      holds.add(hold);
      heldSince.set(hold, Date.now());
      return () => {
        holds.delete(hold);
        heldSince.delete(hold);

        if (holds.size === 0) {
          wakeWaiting();
        }
      };
    }
  };
}
