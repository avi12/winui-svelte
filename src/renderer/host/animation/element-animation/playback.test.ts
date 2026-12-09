import { createClock, FRAME, mountFixture, PAST_THE_END, staticPanelsOf } from "#src/renderer/host/animation/element-animation/test-support/fixtures.js";
import { call, read } from "#src/renderer/host/values/reflect.js";
import { FakeMotionPanel } from "#src/renderer/testing/fake-controls.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Svelte's own transition: / in: / out: / animate: directives and its
// svelte/transition, svelte/animate and svelte/motion helpers on the WinUI
// renderer, run on stand-in controls and a clock the test moves by hand: an
// element that leaves stays until its outro has run, the control's properties
// step with the keyframes Svelte samples and go back, and what WinUI cannot
// animate is said once.

const { enableElementAnimation } = await import("#src/renderer/host/animation/element-animation.js");
const { Tween } = await import("svelte/motion");

test("crossfade sends an element out of one panel and receives it in the other", () => {
  const { clock, warnings, root, mounted, finish } = mountFixture();
  const { left, right } = staticPanelsOf(root);
  const [card] = left.children.items;
  assert.ok(card instanceof FakeMotionPanel);

  mounted.set({ isOnTheLeft: false });
  const [arriving] = right.children.items;
  assert.ok(arriving instanceof FakeMotionPanel && arriving !== card);
  assert.deepEqual(left.children.items, [card], "the old one stays while it is sent");
  clock.advance(FRAME * 3);
  assert.ok(arriving.opacity > 0 && arriving.opacity < 1, `${arriving.opacity} arriving`);
  assert.ok(card.opacity > 0 && card.opacity < 1, `${card.opacity} leaving`);
  assert.deepEqual(arriving.centerPoint, {
    x: 0,
    y: 0,
    z: 0
  }, "it scales from its corner, as crossfade asks");

  clock.advance(PAST_THE_END);
  assert.deepEqual(left.children.items, []);
  assert.deepEqual(right.children.items, [arriving]);
  assert.equal(arriving.opacity, 1);
  assert.deepEqual(arriving.scale, {
    x: 1,
    y: 1,
    z: 1
  });
  assert.deepEqual(warnings, []);
  finish();
});

test("getComputedStyle answers for a WinUI element and refuses anything else", () => {
  const { finish } = mountFixture();
  assert.throws(() => call(globalThis, "getComputedStyle", {}), TypeError);
  finish();
  assert.equal(read(globalThis, "getComputedStyle"), undefined, "turned off, it is as it was");
  assert.equal(read(globalThis, "requestAnimationFrame"), undefined);
});

test("enabling again without options keeps the one that is on", () => {
  const first = enableElementAnimation({ clock: createClock() });
  const second = enableElementAnimation();
  assert.equal(second, first);
  first();
});

test("svelte/motion's Tween steps on the animation frames", async () => {
  const disable = enableElementAnimation({
    clock: {
      now: () => performance.now(),
      every(onFrame) {
        const timer = setInterval(onFrame, FRAME / 4);
        return () => clearInterval(timer);
      }
    }
  });
  const tween = new Tween(0, { duration: FRAME * 2 });
  const finished = tween.set(1);
  await finished;
  assert.equal(tween.current, 1);
  disable();
});
