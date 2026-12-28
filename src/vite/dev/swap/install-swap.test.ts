import { createInstallSwap } from "./install-swap.ts";
import type { ChangeOutcome } from "./change/apply-change.ts";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";
import type { InstallResult } from "#src/vite/dev/live/dependencies/install-messages.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// A thread keeps a change only when the server says every thread took it.

function applied() {
  const calls: string[] = [];
  const outcome = {
    result: {
       kind: SwapResultKind.APPLIED 
    },
    settle: {
      commit: () => calls.push("commit"),
      undo() {
        calls.push("undo");
        return Promise.resolve();
      }
    }
  } satisfies ChangeOutcome;
  return {
    calls,
    outcome
  };
}

test("a change is kept when the server commits, and taken back when it does not", async () => {
  const sent: InstallResult[] = [];
  const install = createInstallSwap({ send: result => sent.push(result) });
  const kept = applied();
  const keeping = install.settle({
    transaction: 1,
    outcome: kept.outcome
  });
  assert.deepEqual(sent, [{
    transaction: 1,
    isApplied: true
  }]);
  assert.deepEqual(kept.calls, []);
  install.finish({
    transaction: 1,
    isCommitted: true
  });
  assert.equal(await keeping, true);
  assert.deepEqual(kept.calls, ["commit"]);

  const undone = applied();
  const undoing = install.settle({
    transaction: 2,
    outcome: undone.outcome
  });
  install.finish({
    transaction: 2,
    isCommitted: false
  });
  assert.equal(await undoing, false);
  assert.deepEqual(undone.calls, ["undo"]);
});

test("a part that failed says why, and a thread with nothing to change is applied", async () => {
  const sent: InstallResult[] = [];
  const install = createInstallSwap({ send: result => sent.push(result) });
  const failing = install.settle({
    transaction: 3,
    outcome: {
      result: {
        kind: SwapResultKind.FAILED,
        reason: "boom"
      },
      undoneBy: new Error("boom")
    }
  });
  const idle = install.settle({
    transaction: 4,
    outcome: null
  });
  install.finish({
    transaction: 3,
    isCommitted: false
  });
  install.finish({
    transaction: 4,
    isCommitted: true
  });
  await Promise.all([failing, idle]);
  assert.deepEqual(sent, [{
    transaction: 3,
    isApplied: false,
    reason: "boom"
  }, {
    transaction: 4,
    isApplied: true
  }]);
});

test("a thread that hears no decision keeps the change", async () => {
  const install = createInstallSwap({
    send: () => undefined,
    decisionLimitMilliseconds: 20
  });
  const kept = applied();
  assert.equal(
    await install.settle({
    transaction: 5,
    outcome: kept.outcome
  }), true
  );
  assert.deepEqual(kept.calls, ["commit"]);
});

test("a part that throws tells the server at once, and the error goes on to the thread", async () => {
  const sent: InstallResult[] = [];
  const install = createInstallSwap({ send: result => sent.push(result) });
  const boom = new Error("boom");
  function take() {
    return Promise.reject(boom);
  }

  await assert.rejects(
          install.attempt({
    transaction: 6,
    take
  }), boom
        );
  assert.deepEqual(sent, [{
    transaction: 6,
    isApplied: false,
    reason: "boom"
  }]);
  await assert.rejects(
          install.attempt({
    transaction: undefined,
    take
  }), boom
        );
  assert.equal(sent.length, 1);
});

test("a change that starts ends the wait for the decision of one that never finishes, and keeps that one", async () => {
  const install = createInstallSwap({ send: () => undefined });
  const abandoned = applied();
  const waiting = install.settle({
    transaction: 7,
    outcome: abandoned.outcome
  });
  install.supersede({ transaction: 8 });
  assert.equal(await waiting, true);
  assert.deepEqual(abandoned.calls, ["commit"]);

  const current = applied();
  const deciding = install.settle({
    transaction: 9,
    outcome: current.outcome
  });
  install.supersede({ transaction: 9 });
  install.finish({
    transaction: 9,
    isCommitted: false
  });
  assert.equal(await deciding, false);
  assert.deepEqual(current.calls, ["undo"]);
});

test("a change whose start came after a newer one began is kept at once, since the server that would decide it is gone", async () => {
  const install = createInstallSwap({
    send: () => undefined,
    decisionLimitMilliseconds: 60_000
  });
  const late = applied();
  // The newer change's start is heard while this thread still takes the older one's part
  install.supersede({ transaction: 8 });
  const settled = await Promise.race([
    install.settle({
      transaction: 7,
      outcome: late.outcome
    }),
    new Promise<string>(resolve => setTimeout(resolve, 500, "still waiting"))
  ]);
  assert.equal(settled, true);
  assert.deepEqual(late.calls, ["commit"]);
});
