import { createReloadTracker } from "./reload-tracker.ts";
import { parseSwapResult, SwapRestartReason, SwapResultKind } from "./swap-result.ts";
import { SwapEventKind, SwapPhase } from "./swap-state.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("awaitSwap resolves at once when nothing is in flight", async () => {
  await createReloadTracker().awaitSwap();
});

test("awaitSwap waits for the swap in flight, and lastError keeps its reason", async () => {
  const tracker = createReloadTracker();
  tracker.dispatch({ kind: SwapEventKind.STARTED });
  let isDone = false;
  const waiting = tracker.awaitSwap().then(() => {
    isDone = true;
  });
  await Promise.resolve();
  assert.equal(isDone, false);
  tracker.dispatch({
    kind: SwapEventKind.FINISHED,
    result: {
      kind: SwapResultKind.FAILED,
      reason: "boom"
    }
  });
  await waiting;
  assert.equal(tracker.reloadState.phase, SwapPhase.FAILED);
  assert.equal(tracker.reloadState.lastError, "boom");
  tracker.dispatch({ kind: SwapEventKind.STARTED });
  tracker.dispatch({
    kind: SwapEventKind.FINISHED,
    result: {
       kind: SwapResultKind.APPLIED 
    }
  });
  assert.equal(tracker.reloadState.lastError, undefined);
});

test("a restart result stays pending with its reason", () => {
  const tracker = createReloadTracker();
  tracker.dispatch({
    kind: SwapEventKind.FINISHED,
    result: {
      kind: SwapResultKind.RESTART,
      reason: SwapRestartReason.NATIVE_ADDON
    }
  });
  assert.deepEqual([...tracker.reloadState.pendingRestarts], [SwapRestartReason.NATIVE_ADDON]);
});

test("parseSwapResult reads each kind and rejects the rest", () => {
  assert.deepEqual(parseSwapResult(JSON.stringify({ kind: SwapResultKind.RESET })), { kind: SwapResultKind.RESET });
  assert.deepEqual(
    parseSwapResult(
                     JSON.stringify({
    kind: SwapResultKind.RESTART,
    reason: SwapRestartReason.HOST_SCHEMA
  })
                   ), {
    kind: SwapResultKind.RESTART,
    reason: SwapRestartReason.HOST_SCHEMA
  }
  );
  assert.equal(parseSwapResult("{"), undefined);
  assert.equal(parseSwapResult(JSON.stringify({ kind: "other" })), undefined);
  assert.equal(parseSwapResult(1), undefined);
});
