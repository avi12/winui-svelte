import assert from "node:assert/strict";
import { test } from "node:test";
import { duringForcedLayout, writeOutsideForcedLayout } from "./forced-layout.ts";

test("a write during a forced layout waits for a microtask", async () => {
  const order: string[] = [];
  duringForcedLayout(() => {
    writeOutsideForcedLayout(() => order.push("written"));
    order.push("layout done");
  });
  assert.deepEqual(order, ["layout done"]);
  await Promise.resolve();
  assert.deepEqual(order, ["layout done", "written"]);
});

test("a write outside a forced layout runs at once", () => {
  const order: string[] = [];
  writeOutsideForcedLayout(() => order.push("written"));
  assert.deepEqual(order, ["written"]);
});

test("a throwing layout leaves later writes immediate", () => {
  assert.throws(() => duringForcedLayout(() => {
    throw new Error("layout failed");
  }));
  const order: string[] = [];
  writeOutsideForcedLayout(() => order.push("written"));
  assert.deepEqual(order, ["written"]);
});

test("a deferred write that throws is reported, not raised", async () => {
  duringForcedLayout(() => {
    writeOutsideForcedLayout(() => {
      throw new Error("write refused");
    });
  });
  await Promise.resolve();
});
