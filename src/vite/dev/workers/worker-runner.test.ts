import { createWorkerModuleRunner } from "./worker-runner.ts";
import type { Peer } from "./link.ts";
import { resultOf, startMessage } from "#src/vite/dev/live/dependencies/install-messages.js";
import { LiveEvent } from "#src/vite/dev/live/events.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// A server that was replaced never decides its change, so the worker must not wait for it when the next server's change comes

const FIRST = 1000;
const SECOND = 2000;
const ANSWER_LIMIT_MILLISECONDS = 5000;
const POLL_MILLISECONDS = 20;

test("a worker answers a replacing server's change without waiting for the decision of the replaced one", async () => {
  const answered: number[] = [];
  let deliver: ((message: unknown) => void) | undefined;
  const peer: Peer = {
    send(message) {
      const isResult = typeof message === "object" && message !== null && "event" in message && message.event === LiveEvent.INSTALL_RESULT && "data" in message;
      const result = isResult ? resultOf(message.data) : undefined;
      if (result !== undefined) {
        answered.push(result.transaction);
      }
    },
    listen(handler) {
      deliver = handler;
    },
    hold: () => undefined
  };
  createWorkerModuleRunner(peer);
  for (const transaction of [FIRST, SECOND]) {
    deliver?.(
      startMessage({
      transaction,
      moves: [],
      held: []
    })
    );
  }

  const deadline = Date.now() + ANSWER_LIMIT_MILLISECONDS;
  while (!answered.includes(SECOND) && Date.now() < deadline) {
    await sleep(POLL_MILLISECONDS);
  }

  assert.deepEqual(answered, [FIRST, SECOND]);
});
