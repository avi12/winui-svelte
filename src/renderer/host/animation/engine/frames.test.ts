import { createFrames } from "./frames.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// A clock the test ticks by hand.
function manualClock() {
  let onTick: (() => void) | null = null;
  return {
    now: () => 0,
    every(onFrame: () => void) {
      onTick = onFrame;
      return () => {
        onTick = null;
      };
    },
    tick: () => onTick?.()
  };
}

test("a frame callback or a step that throws leaves the rest of the frame running", context => {
  context.mock.method(console, "error", () => undefined);
  const clock = manualClock();
  const frames = createFrames({
    clock,
    onFrame: () => undefined
  });
  let stepped = 0;
  let called = 0;
  frames.requestFrame(() => {
    throw new Error("a broken callback");
  });
  frames.requestFrame(() => {
    called++;
  });
  frames.steps.add(() => {
    throw new Error("a broken step");
  });
  frames.steps.add(() => {
    stepped++;
  });

  clock.tick();
  clock.tick();
  assert.equal(called, 1);
  assert.equal(stepped, 2);
  assert.equal(frames.steps.size, 1, "the step that threw is dropped");
});
