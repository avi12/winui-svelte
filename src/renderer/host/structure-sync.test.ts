import { duringFlush, runningFlush } from "./structure-sync.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("what runs without a break is one flush, and what runs after it another", async () => {
  const first = runningFlush();
  assert.equal(runningFlush(), first);
  await Promise.resolve();
  const second = runningFlush();
  assert.notEqual(second, first);
  duringFlush(() => {
    const flush = runningFlush();
    assert.notEqual(flush, second);
    duringFlush(() => assert.equal(runningFlush(), flush));
  });
  assert.equal(runningFlush(), second);
});
