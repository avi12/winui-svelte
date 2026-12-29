import { LiveEvent } from "#src/vite/dev/live/events.js";
import { createInstallTransaction } from "./install-transaction.ts";
import { finishOf, resultMessage, startOf } from "./install-messages.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The server collects each thread's answer, and tells all of them whether to keep the change.

interface Posted {
  readonly event?: string;
  readonly data?: unknown;
}

function threads({ count, answers }: {
  readonly count: number;
  readonly answers: readonly (string | undefined)[];
}) {
  const posted: Posted[] = [];
  const link: { take?: (data: unknown) => void } = {};
  const transaction = createInstallTransaction({
    post(message: Posted) {
      posted.push(message);
      const id = startOf(message.data)?.transaction;
      if (id === undefined) {
        return;
      }

      for (const reason of answers) {
        queueMicrotask(() => link.take?.(
                               resultMessage({
          transaction: id,
          isApplied: reason === undefined,
          ...reason !== undefined && {
             reason 
          }
        }).data
                             ));
      }
    },
    expected: () => count,
    answerLimitMilliseconds: 200
  });
  link.take = transaction.take;
  return {
    posted,
    transaction
  };
}

test("every thread took the change: it is kept", async () => {
  const { posted, transaction } = threads({
    count: 2,
    answers: [undefined, undefined]
  });
  const outcome = await transaction.apply();
  assert.deepEqual(outcome, {
    isCommitted: true,
    failures: []
  });
  const last = posted.at(-1);
  assert.deepEqual(finishOf(last?.data), {
    transaction: startOf(posted[0]?.data)?.transaction,
    isCommitted: true
  });
});

test("a worker that failed returns every thread, the window too, to the old version", async () => {
  const { posted, transaction } = threads({
    count: 2,
    answers: [undefined, "the worker could not evaluate part.ts"]
  });
  const outcome = await transaction.apply();
  assert.equal(outcome.isCommitted, false);
  assert.deepEqual(outcome.failures, ["the worker could not evaluate part.ts"]);
  assert.deepEqual(finishOf(posted.at(-1)?.data), {
    transaction: startOf(posted[0]?.data)?.transaction,
    isCommitted: false
  });
});

test("a thread that never answers is waited for only so long, and its silence is no failure", async () => {
  const { transaction } = threads({
    count: 2,
    answers: [undefined]
  });
  const started = performance.now();
  const outcome = await transaction.apply();
  assert.equal(outcome.isCommitted, true);
  assert.ok(performance.now() - started >= 150);
});

test("a change waits while an install holds it, and changes follow one another", async () => {
  const { posted, transaction } = threads({
    count: 1,
    answers: [undefined]
  });
  const release = transaction.hold();
  const first = transaction.apply();
  const second = transaction.apply();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(posted.length, 0);
  release();
  await Promise.all([first, second]);
  assert.equal(posted.filter(message => message.event === LiveEvent.REVALIDATE).length, 2);
});

test("with no thread connected there is nothing to apply", async () => {
  const { posted, transaction } = threads({
    count: 0,
    answers: []
  });
  assert.equal((await transaction.apply()).isCommitted, true);
  assert.equal(posted.length, 0);
});

test("a server that takes over from another numbers its changes apart from the first one's", async () => {
  const first = threads({
    count: 1,
    answers: [undefined]
  });
  await first.transaction.apply();
  const [firstStart] = first.posted;
  // A moment later in the clock, as a generation that replaces one a few milliseconds old
  await new Promise(resolve => setTimeout(resolve, 5));
  const second = threads({
    count: 1,
    answers: [undefined]
  });
  await second.transaction.apply();
  const [secondStart] = second.posted;
  const numbers = [startOf(firstStart?.data)?.transaction, startOf(secondStart?.data)?.transaction];
  assert.equal(numbers.every(number => number !== undefined && number > 1), true);
  assert.notEqual(numbers[0], numbers[1]);
});

test("a hold that nobody releases is dropped at the limit, and the changes behind it go on", async () => {
  const { posted, transaction } = threads({
    count: 1,
    answers: [undefined]
  });
  transaction.hold();
  const outcome = await transaction.apply();
  assert.equal(outcome.isCommitted, true);
  assert.equal(posted.filter(message => message.event === LiveEvent.REVALIDATE).length, 1);
  // The queue goes on after it, with the hold gone
  assert.equal((await transaction.apply()).isCommitted, true);
});
