import { FakeMotionPanel } from "#src/renderer/testing/fake-controls.js";
import { holdPresence, presentPresence } from "#src/renderer/host/animation/presence.js";
import { createTreeRenderer } from "#src/renderer/tree/tree.js";
import { animateOn, assertNear, FRAME } from "#src/web-apis/animation/animations/test-support/fixtures.js";
import { CompositionTarget } from "#winui/microsoft/ui/xaml/media/CompositionTarget";
import assert from "node:assert/strict";
import { mock, test } from "node:test";

// element.animate() on a control that runs it on the composition thread: the
// stand-in compositor records the keyframe animations it is given, and the UI
// thread's values must still say where the animation is when it ends or stops.

const { installAnimations } = await import("./animations.ts");

const FOLD_DURATION = 300;

const PAST_THE_FOLD = FOLD_DURATION + FRAME * 2;

const FOLDED_SCALE = 0.9;

const FOLDED_DROP = 24;

const SHOWN = {
  opacity: 1,
  translate: "0px 0px",
  scale: "1"
};

const FOLDED = {
  opacity: 0,
  translate: `0px ${FOLDED_DROP}px`,
  scale: `${FOLDED_SCALE}`
};

const FOLD_OPTIONS = {
  duration: FOLD_DURATION,
  easing: "cubic-bezier(0, 0, 0.58, 1)",
  fill: "forwards"
};

interface RecordedAnimation {
  target: string;
  duration: unknown;
  readonly frames: [number, unknown][];
  insertKeyFrameWithEasingFunction: (progress: number, value: unknown, easing: unknown) => void;
}

function recordedAnimation() {
  const animation: RecordedAnimation = {
    target: "",
    duration: 0,
    frames: [],
    insertKeyFrameWithEasingFunction(progress, value) {
      animation.frames.push([progress, value]);
    }
  };
  return animation;
}

class ComposingPanel extends FakeMotionPanel {
  readonly running = new Set<RecordedAnimation>();
  readonly started: RecordedAnimation[] = [];

  startAnimation(animation: RecordedAnimation) {
    this.running.add(animation);
    this.started.push(animation);
  }

  stopAnimation(animation: RecordedAnimation) {
    this.running.delete(animation);
  }
}

function createClock() {
  let time = 0;
  let onFrame: (() => void) | null = null;
  return {
    now: () => time,
    every(callback: () => void) {
      onFrame = callback;
      return () => {
        onFrame = null;
      };
    },
    advance(milliseconds: number) {
      for (let elapsed = 0; elapsed < milliseconds; elapsed += FRAME) {
        time += FRAME;
        onFrame?.();
      }
    }
  };
}

function setup() {
  const compositor = {
    createScalarKeyFrameAnimation: recordedAnimation,
    createVector3KeyFrameAnimation: recordedAnimation,
    createLinearEasingFunction: () => ({}),
    createCubicBezierEasingFunction: () => ({})
  };
  const compositorMock = mock.method(CompositionTarget, "getCompositorForCurrentThread", () => compositor);
  const clock = createClock();
  const uninstall = installAnimations({
    clock,
    isMotionReduced: () => false,
    warn: () => undefined
  });
  const control = new ComposingPanel();
  const tree = createTreeRenderer<{ control: ComposingPanel }>({
    create: () => ({ control }),
    setAttribute() {},
    removeAttribute() {},
    childrenChanged() {},
    fragmentChanged() {},
    removed() {},
    listen: () => null
  });
  const element = tree.createElement("fake-panel");
  return {
    clock,
    control,
    element,
    finish() {
      uninstall();
      compositorMock.mock.restore();
    }
  };
}

function assertFolded(control: ComposingPanel) {
  assertNear({
    actual: control.opacity,
    expected: 0
  });
  assert.deepEqual(control.translation, {
    x: 0,
    y: FOLDED_DROP,
    z: 0
  });
  assertNear({
    actual: control.scale.x,
    expected: FOLDED_SCALE
  });
}

test("fill forwards on the composition thread holds the end on the UI thread too, and finished resolves", async () => {
  const { clock, control, element, finish } = setup();
  const animation = animateOn({
    element,
    keyframes: [SHOWN, FOLDED],
    options: FOLD_OPTIONS
  });
  assert.deepEqual(control.started.map(started => started.target).toSorted(), ["Opacity", "Scale", "Translation"]);
  clock.advance(PAST_THE_FOLD);
  await animation.finished;
  assert.equal(animation.playState, "finished");
  assertFolded(control);
  clock.advance(FRAME * 2);
  assertFolded(control);
  finish();
});

test("cancel on the composition thread stops it, rejects finished with AbortError and gives the values back", async () => {
  const { clock, control, element, finish } = setup();
  const animation = animateOn({
    element,
    keyframes: [SHOWN, FOLDED],
    options: FOLD_OPTIONS
  });
  clock.advance(FRAME * 2);
  animation.cancel();
  clock.advance(FRAME);
  await assert.rejects(animation.finished, { name: "AbortError" });
  assert.equal(control.running.size, 0, "the composition animations are stopped");
  assert.equal(control.opacity, 1);
  assert.deepEqual(control.translation, {
    x: 0,
    y: 0,
    z: 0
  });
  finish();
});

test("a held pose cancelled for a fold on the same properties starts the fold from it and holds the fold's end", async () => {
  const { clock, control, element, finish } = setup();
  const pose = animateOn({
    element,
    keyframes: [SHOWN, SHOWN],
    options: {
      duration: 0,
      fill: "forwards"
    }
  });
  clock.advance(FRAME);
  pose.cancel();
  const fold = animateOn({
    element,
    keyframes: [SHOWN, FOLDED],
    options: FOLD_OPTIONS
  });
  assert.equal(control.opacity, 1, "it starts from the pose");
  const opacity = control.started.find(started => started.target === "Opacity");
  assert.deepEqual(opacity?.frames.map(([, value]) => value), [1, 0]);
  assert.equal(pose.playState, "idle");
  clock.advance(PAST_THE_FOLD);
  await fold.finished;
  assertFolded(control);
  finish();
});

test("a transformOrigin in the keyframes keeps the animation on the UI thread, about that origin", () => {
  const { clock, control, element, finish } = setup();
  animateOn({
    element,
    keyframes: [{
      ...SHOWN,
      transformOrigin: "right bottom"
    }, {
      ...FOLDED,
      transformOrigin: "right bottom"
    }],
    options: FOLD_OPTIONS
  });
  assert.equal(control.started.length, 0);
  clock.advance(FRAME);
  assert.deepEqual(control.centerPoint, {
    x: control.actualSize.x,
    y: control.actualSize.y,
    z: 0
  });
  assert.ok(control.opacity < 1);
  clock.advance(PAST_THE_FOLD);
  assertFolded(control);
  finish();
});

test("an animation the UI thread runs takes over the properties another runs on the composition thread", () => {
  const { clock, control, element, finish } = setup();
  animateOn({
    element,
    keyframes: [SHOWN, FOLDED],
    options: FOLD_OPTIONS
  });
  clock.advance(FRAME * 2);
  animateOn({
    element,
    keyframes: [{
      opacity: 0.5,
      transformOrigin: "right bottom"
    }, {
      opacity: 0.5,
      transformOrigin: "right bottom"
    }],
    options: {
      duration: FOLD_DURATION,
      fill: "forwards"
    }
  });
  clock.advance(FRAME);
  const opacity = control.started.find(started => started.target === "Opacity");
  assert.ok(opacity !== undefined && !control.running.has(opacity), "the composed opacity is stopped");
  assert.equal(control.opacity, 0.5);
  finish();
});

test("an animation in a window that has not drawn a frame since it showed waits on its start pose for that frame", async () => {
  const { clock, control, element, finish } = setup();
  holdPresence(control);
  const animation = animateOn({
    element,
    keyframes: [SHOWN, FOLDED],
    options: FOLD_OPTIONS
  });
  clock.advance(PAST_THE_FOLD);
  assert.equal(control.opacity, 1, "the start pose is held");
  assert.equal(animation.currentTime, 0);
  assert.equal(control.started.length, 0, "nothing runs on the composition thread yet");
  presentPresence(control);
  assert.equal(control.started.length, 3);
  clock.advance(FRAME);
  assert.ok(animation.currentTime !== null && animation.currentTime > 0 && animation.currentTime < FOLD_DURATION);
  clock.advance(PAST_THE_FOLD);
  await animation.finished;
  assertFolded(control);
  finish();
});

test("a waiting animation that is cancelled never starts", () => {
  const { clock, control, element, finish } = setup();
  holdPresence(control);
  const animation = animateOn({
    element,
    keyframes: [SHOWN, FOLDED],
    options: FOLD_OPTIONS
  });
  animation.cancel();
  presentPresence(control);
  clock.advance(PAST_THE_FOLD);
  assert.equal(control.started.length, 0);
  assert.equal(animation.playState, "idle");
  assert.equal(control.opacity, 1);
  finish();
});
