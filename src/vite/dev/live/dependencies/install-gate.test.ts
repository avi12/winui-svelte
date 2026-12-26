import { createInstallGate } from "./install-gate.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// One install, noticed by its files and by the manifest, starts the server again once.

test("what is noticed while an install is waited for joins it, and what comes after it is another", async () => {
  const steps: string[] = [];
  const settled = Promise.withResolvers<void>();
  const request = createInstallGate({
    hold() {
      steps.push("hold");
      return () => {
        steps.push("release");
      };
    },
    settle: () => settled.promise,
    async restart() {
      steps.push("restart");
    }
  });
  const both = [request(), request()];
  settled.resolve();
  await Promise.all(both);
  assert.deepEqual(steps, ["hold", "restart", "release"]);
  await request();
  assert.deepEqual(steps, ["hold", "restart", "release", "hold", "restart", "release"]);
});

test("a server that closed meanwhile does not start again", async () => {
  const closing = new AbortController();
  let restarts = 0;
  const request = createInstallGate({
    hold: () => () => undefined,
    settle: () => Promise.resolve(),
    async restart() {
      restarts += 1;
    },
    signal: closing.signal
  });
  closing.abort();
  await request();
  assert.equal(restarts, 0);
});

test("an install that cannot be taken lets later changes through", async () => {
  let isHeld = false;
  const request = createInstallGate({
    hold() {
      isHeld = true;
      return () => {
        isHeld = false;
      };
    },
    settle: () => Promise.reject(new Error("no install")),
    restart: () => Promise.resolve()
  });
  await assert.rejects(request(), /no install/u);
  assert.equal(isHeld, false);
});
