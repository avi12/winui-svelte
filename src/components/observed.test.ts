import assert from "node:assert/strict";
import { test } from "node:test";
import { duringForcedLayout } from "#src/renderer/host/forced-layout.js";
import type { Linker } from "./runtime.svelte.ts";
import { observe } from "./observed.ts";

function observed() {
  const bound = { mode: "compact" };
  let current = "compact";
  let raise = () => {};
  observe({
    link: { add() {} } as unknown as Linker,
    bound,
    key: "mode",
    read: () => current,
    subscribers: [handler => {
      raise = handler;
      return () => {};
    }]
  });
  return {
    bound,
    change(mode: string) {
      current = mode;
      raise();
    }
  };
}

test("a change raised during a forced layout is written after it", async () => {
  const { bound, change } = observed();
  duringForcedLayout(() => change("minimal"));
  assert.equal(bound.mode, "compact");
  await Promise.resolve();
  assert.equal(bound.mode, "minimal");
});

test("a change raised outside a forced layout is written at once", () => {
  const { bound, change } = observed();
  change("minimal");
  assert.equal(bound.mode, "minimal");
});
