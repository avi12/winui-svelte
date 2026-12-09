import { read } from "#src/renderer/host/values/reflect.js";
import {
  animateOn,
  assertNear,
  DURATION,
  FADE,
  FRAME,
  HALF,
  setup
} from "#src/web-apis/animation/animations/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { Animation, KeyframeEffect } = await import("./animations.ts");

const QUARTER = DURATION / 4;

const QUARTER_OPACITY = 0.25;

const HALF_OPACITY = 0.5;

test("animate() draws the keyframes on the control, finishes, and gives the control back", async () => {
  const { clock, control, element, uninstall } = setup();
  const animation = animateOn({
    element,
    keyframes: FADE,
    options: DURATION
  });
  const events: string[] = [];
  animation.addEventListener("finish", () => events.push("finish"));
  animation.onfinish = () => events.push("onfinish");
  assert.equal(animation.playState, "running");
  clock.advance(HALF);
  assertNear({
    actual: control.opacity,
    expected: 0.5
  });
  assert.equal(animation.currentTime, HALF);
  clock.advance(DURATION);
  assert.equal(animation.playState, "finished");
  assertNear({
    actual: control.opacity,
    expected: 1
  });
  assert.deepEqual(events.toSorted(), ["finish", "onfinish"]);
  assert.equal(await animation.finished, animation);
  uninstall();
});

test("fill: forwards keeps the last keyframe", () => {
  const { clock, control, element, uninstall } = setup();
  animateOn({
    element,
    keyframes: FADE,
    options: {
      duration: DURATION,
      fill: "forwards"
    }
  });
  clock.advance(DURATION * 2);
  assertNear({
    actual: control.opacity,
    expected: 0
  });
  uninstall();
});

test("pause holds the time, play carries on, and currentTime seeks", () => {
  const { clock, control, element, uninstall } = setup();
  const animation = animateOn({
    element,
    keyframes: FADE,
    options: DURATION
  });
  clock.advance(HALF);
  animation.pause();
  assert.equal(animation.playState, "paused");
  clock.advance(DURATION);
  assertNear({
    actual: control.opacity,
    expected: 0.5
  });
  animation.currentTime = QUARTER;
  assertNear({
    actual: control.opacity,
    expected: 0.75
  });
  animation.play();
  clock.advance(QUARTER);
  assertNear({
    actual: control.opacity,
    expected: 0.5
  });
  uninstall();
});

test("reverse plays back from where it is, and the playback rate scales time", () => {
  const { clock, control, element, uninstall } = setup();
  const animation = animateOn({
    element,
    keyframes: FADE,
    options: DURATION
  });
  clock.advance(HALF);
  animation.reverse();
  clock.advance(QUARTER);
  assertNear({
    actual: control.opacity,
    expected: 0.75
  });
  animation.playbackRate = -2;
  clock.advance(QUARTER);
  assertNear({
    actual: control.opacity,
    expected: 1
  });
  assert.equal(animation.playState, "finished", "it ran back to its start");
  uninstall();
});

test("delay, iterations, direction and easing shape the progress", () => {
  const { clock, control, element, uninstall } = setup();
  animateOn({
    element,
    keyframes: FADE,
    options: {
      duration: DURATION,
      delay: DURATION,
      iterations: 2,
      direction: "alternate",
      fill: "both"
    }
  });
  assertNear({
    actual: control.opacity,
    expected: 1
  });
  clock.advance(DURATION + HALF);
  assertNear({
    actual: control.opacity,
    expected: 0.5
  });
  clock.advance(DURATION);
  assertNear({
    actual: control.opacity,
    expected: 0.5
  });
  clock.advance(HALF * 2);
  assertNear({
    actual: control.opacity,
    expected: 1
  });
  uninstall();
});

test("an easing bends the progress", () => {
  const { clock, control, element, uninstall } = setup();
  animateOn({
    element,
    keyframes: FADE,
    options: {
      duration: DURATION,
      easing: "steps(2, end)"
    }
  });
  clock.advance(HALF - FRAME);
  assertNear({
    actual: control.opacity,
    expected: 1
  });
  clock.advance(FRAME * 2);
  assertNear({
    actual: control.opacity,
    expected: 0.5
  });
  uninstall();
});

test("finish jumps to the end and cancel rejects finished and fires cancel", async () => {
  const { clock, control, element, uninstall } = setup();
  const finishing = animateOn({
    element,
    keyframes: FADE,
    options: {
      duration: DURATION,
      fill: "forwards"
    }
  });
  finishing.finish();
  assertNear({
    actual: control.opacity,
    expected: 0
  });
  assert.equal(finishing.playState, "finished");
  const cancelled = animateOn({
    element,
    keyframes: FADE,
    options: DURATION
  });
  const events: string[] = [];
  cancelled.oncancel = () => events.push("cancel");
  cancelled.cancel();
  clock.advance(FRAME);
  assert.deepEqual(events, ["cancel"]);
  assert.equal(cancelled.playState, "idle");
  assert.equal(cancelled.currentTime, null);
  await assert.rejects(cancelled.finished, { name: "AbortError" });
  uninstall();
});

function animationsOn({ element, options }: {
  element: object;
  options: readonly [unknown, unknown][];
}) {
  return options.map(([keyframes, timing]) => animateOn({
    element,
    keyframes,
    options: timing
  }));
}

test("composite add and accumulate join the values underneath, as the web's", () => {
  const { clock, control, element, uninstall } = setup();
  control.opacity = QUARTER_OPACITY;
  const [, added] = animationsOn({
    element,
    options: [
      [{
         translate: ["10px", "10px"],
         scale: ["2", "2"] 
      }, DURATION],
      [{
         translate: ["5px", "5px"],
         scale: ["3", "3"],
         opacity: [HALF_OPACITY, HALF_OPACITY] 
      }, {
        duration: DURATION,
        composite: "add"
      }]
    ]
  });
  clock.advance(FRAME);
  assert.equal(control.translation.x, 15);
  assert.equal(control.scale.x, 6);
  assertNear({
    actual: control.opacity,
    expected: QUARTER_OPACITY + HALF_OPACITY
  });

  const effect = added?.effect;
  assert.ok(effect);
  effect.composite = "accumulate";
  assert.equal(control.scale.x, 4);

  effect.composite = "replace";
  assert.equal(control.translation.x, 5);
  assert.equal(control.scale.x, 3);
  uninstall();
});

test("a keyframe's composite wins over the effect's, and a wrong one is refused", () => {
  const { clock, control, element, uninstall } = setup();
  animationsOn({
    element,
    options: [
      [{ translate: ["10px", "10px"] }, DURATION],
      [{
         translate: ["4px", "4px"],
         composite: ["replace", "add"] 
      }, DURATION]
    ]
  });
  clock.advance(HALF);
  assertNear({
    actual: Math.round(control.translation.x),
    expected: 9
  });

  assert.throws(() => new KeyframeEffect(element, [{ composite: "sum" }]), TypeError);
  uninstall();
});

test("getAnimations lists the element's running animations", () => {
  const { clock, element, uninstall } = setup();
  const animation = animateOn({
    element,
    keyframes: FADE,
    options: DURATION
  });
  const getAnimations = read(element, "getAnimations");
  assert.equal(typeof getAnimations, "function");
  function listed() {
    const result: unknown = typeof getAnimations === "function" ? getAnimations.call(element) : [];
    return Array.isArray(result) ? result : [];
  }
  assert.deepEqual(listed(), [animation]);
  animation.cancel();
  clock.advance(FRAME);
  assert.deepEqual(listed(), []);
  uninstall();
});

function listOf(owner: object) {
  const getAnimations = read(owner, "getAnimations");
  const isDefined = typeof getAnimations === "function";
  const result: unknown = isDefined ? getAnimations.call(owner) : null;
  assert.ok(Array.isArray(result));
  return result;
}

test("document.getAnimations lists what still plays or fills on mounted elements, in the order made", () => {
  const { clock, element, uninstall } = setup();
  const [first, second] = animationsOn({
    element,
    options: [
      [FADE, {
        duration: DURATION,
        fill: "forwards"
      }],
      [FADE, QUARTER]
    ]
  });
  const { document } = globalThis;
  assert.deepEqual(listOf(document), []);

  element.renderer.createFragment().appendChild(element);
  first?.pause();
  first?.play();
  assert.deepEqual(listOf(document), [first, second]);

  clock.advance(DURATION + FRAME);
  assert.deepEqual(listOf(document), [first]);
  assert.deepEqual(listOf(element), [first]);

  second?.play();
  assert.deepEqual(listOf(document), [first, second]);

  first?.cancel();
  second?.finish();
  assert.deepEqual(listOf(document), []);
  uninstall();
  assert.equal(typeof read(globalThis, "document"), "undefined");
});

test("a KeyframeEffect with property-indexed keyframes stays idle until it plays, and takes new timing", () => {
  const { clock, control, element, uninstall } = setup();
  const effect = new KeyframeEffect(element, { opacity: [1, 0] }, DURATION);
  const animation = new Animation(effect);
  assert.equal(animation.playState, "idle");
  assert.deepEqual(effect.getKeyframes(), [{ opacity: 1 }, { opacity: 0 }]);
  animation.play();
  clock.advance(HALF);
  assertNear({
    actual: control.opacity,
    expected: 0.5
  });
  effect.updateTiming({ duration: DURATION * 2 });
  assertNear({
    actual: control.opacity,
    expected: 0.75
  });
  assert.equal(effect.getComputedTiming().endTime, DURATION * 2);
  assertNear({
    actual: effect.getComputedTiming().progress ?? 0,
    expected: 0.25
  });
  uninstall();
});

test("the connected-animation extras go to WinUI's service by key", () => {
  const calls: string[] = [];
  const { element, uninstall } = setup({
    prepareToAnimate: key => calls.push(`prepare ${key}`),
    getAnimation: key => ({
      tryStart() {
        calls.push(`start ${key}`);
        return key === "photo";
      }
    })
  });
  const prepare = read(element, "prepareConnectedAnimation");
  const start = read(element, "startConnectedAnimation");
  assert.ok(typeof prepare === "function" && typeof start === "function");
  prepare.call(element, "photo");
  assert.equal(start.call(element, "photo"), true);
  assert.equal(start.call(element, "other"), false);
  assert.deepEqual(calls, ["prepare photo", "start photo", "start other"]);
  uninstall();
});
