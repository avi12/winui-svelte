import { read } from "#src/renderer/host/values/reflect.js";
import { FakeMotionPanel } from "#src/renderer/testing/fake-controls.js";
import { createTreeRenderer } from "#src/renderer/tree/tree.js";
import type { AnimationsInstallOptions } from "#src/web-apis/animation/animations.js";
import assert from "node:assert/strict";

const { Animation, installAnimations } = await import("#src/web-apis/animation/animations.js");

export const FRAME = 16;

export const DURATION = 192;

export const HALF = DURATION / 2;

export const FADE = [{ opacity: 1 }, { opacity: 0 }];

const TOLERANCE = 1e-6;

/**
 *
 */
export function assertNear({ actual, expected }: {
  actual: number;
  expected: number;
}) {
  assert.ok(Math.abs(actual - expected) < TOLERANCE, `${actual} is not ${expected}`);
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

/**
 *
 */
export function setup(connectedAnimations?: AnimationsInstallOptions["connectedAnimations"]) {
  const clock = createClock();
  const uninstall = installAnimations({
    clock,
    isMotionReduced: () => false,
    warn: () => undefined,
    ...connectedAnimations === undefined ? {} : { connectedAnimations }
  });
  const control = new FakeMotionPanel();
  const tree = createTreeRenderer<{ control: FakeMotionPanel }>({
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
    uninstall
  };
}

/**
 *
 */
export function animateOn({ element, keyframes, options }: {
  element: object;
  keyframes: unknown;
  options: unknown;
}) {
  const animate = read(element, "animate");
  const isDefined = typeof animate === "function";
  if (!isDefined) {
    throw new TypeError("animate is not defined on the element");
  }

  const result: unknown = animate.call(element, keyframes, options);
  if (!(result instanceof Animation)) {
    throw new TypeError("animate did not give an Animation");
  }

  return result;
}
