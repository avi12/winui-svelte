import { closureSlot, fillClosureSlot } from "./closure-slot.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const LEGACY_ORIGINS_KEY = Symbol.for("winui-svelte.dev.closure-origins");

test("a running app whose old dev runtime kept the origins alone swaps onto the slot and keeps them", () => {
  const legacy = new WeakMap<object, string>();
  const closure = {};
  legacy.set(closure, "/app/old.ts");
  // The shape a dev runtime before 0.2.1 left: a bare WeakMap, not configurable
  Object.defineProperty(globalThis, LEGACY_ORIGINS_KEY, { value: legacy });

  const filled = fillClosureSlot({
    origins: new WeakMap(),
    onSwap: () => () => undefined
  });

  assert.equal(filled.origins, legacy);
  assert.equal(closureSlot()?.origins.get(closure), "/app/old.ts");
  const refilled = fillClosureSlot({
    origins: new WeakMap(),
    onSwap: () => () => undefined
  });
  assert.equal(refilled, filled);
});
