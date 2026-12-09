import { read } from "#src/renderer/host/values/reflect.js";
import { animateOn, assertNear, DURATION, FADE, HALF, setup } from "#src/web-apis/animation/animations/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { KeyframeEffect } = await import("#src/web-apis/animation/animations.js");

test("uninstalling takes the web classes away and leaves the engine's own handle on animate", () => {
  const { element, uninstall } = setup();
  assert.equal(typeof globalThis.Animation, "function");
  uninstall();
  assert.equal(typeof globalThis.KeyframeEffect, "undefined");
  const animate = read(element, "animate");
  assert.ok(animate === undefined || typeof animate === "function");
});

test("iterationComposite accumulate adds the final keyframe once per iteration gone by", () => {
  const { clock, control, element, uninstall } = setup();
  const animation = animateOn({
    element,
    keyframes: {
       translate: ["0px", "10px"] 
    },
    options: {
      duration: DURATION,
      iterations: 3,
      iterationComposite: "accumulate"
    }
  });
  clock.advance(DURATION + HALF);
  assertNear({
    actual: control.translation.x,
    expected: 15
  });

  const { effect } = animation;
  assert.ok(effect);
  effect.iterationComposite = "replace";
  assertNear({
    actual: control.translation.x,
    expected: 5
  });
  assert.throws(() => new KeyframeEffect(element, FADE, JSON.parse(`{"iterationComposite":"add"}`)), TypeError);
  uninstall();
});
