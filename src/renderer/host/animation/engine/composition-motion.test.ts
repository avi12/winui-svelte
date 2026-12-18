import { isComposable } from "./composition-motion.ts";
import { resolveTiming } from "#src/renderer/host/animation/animation-timing.js";
import { PoseField } from "#src/renderer/host/animation/keyframes.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Which animations the composition thread runs: the ones it can follow exactly.

const RISE_MILLISECONDS = 400;
const RISE = 24;
const fields = new Set<string>([PoseField.OPACITY, PoseField.TRANSLATION]);
const from = {
  [PoseField.OPACITY]: 0,
  [PoseField.TRANSLATION]: {
    x: 0,
    y: RISE,
    z: 0
  }
};
const to = {
  [PoseField.OPACITY]: 1,
  [PoseField.TRANSLATION]: {
    x: 0,
    y: 0,
    z: 0
  }
};

test("an opacity and translate animation from one pose to another, on any curve, runs on the composition thread", () => {
  const isRiseComposed = isComposable({
      poses: [from, to],
      fields,
      timing: resolveTiming({
        duration: RISE_MILLISECONDS,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
        fill: "forwards"
      })
  });
  assert.equal(isRiseComposed, true);
});

test("many keyframes run there on a linear curve only, as Svelte's transitions make them", () => {
  const poses = [from, to, from];
  const isLinearComposed = isComposable({
      poses,
      fields,
      timing: resolveTiming({ duration: RISE_MILLISECONDS })
  });
  assert.equal(isLinearComposed, true);
  const isEasedComposed = isComposable({
      poses,
      fields,
      timing: resolveTiming({
        duration: RISE_MILLISECONDS,
        easing: "ease-out"
      })
  });
  assert.equal(isEasedComposed, false);
});

test("a size, a delay, a repeat or a keyframe that leaves a field out stays on the UI thread", () => {
  const timing = resolveTiming({ duration: RISE_MILLISECONDS });
  const isHeightComposed = isComposable({
      poses: [{ [PoseField.HEIGHT]: 0 }, { [PoseField.HEIGHT]: RISE }],
      fields: new Set<string>([PoseField.HEIGHT]),
      timing
  });
  assert.equal(isHeightComposed, false);
  const isDelayComposed = isComposable({
      poses: [from, to],
      fields,
      timing: resolveTiming({
        duration: RISE_MILLISECONDS,
        delay: RISE
      })
  });
  assert.equal(isDelayComposed, false);
  const isRepeatComposed = isComposable({
      poses: [from, to],
      fields,
      timing: resolveTiming({
        duration: RISE_MILLISECONDS,
        iterations: 2
      })
  });
  assert.equal(isRepeatComposed, false);
  const isPartialComposed = isComposable({
      poses: [{ [PoseField.OPACITY]: 0 }, to],
      fields,
      timing
  });
  assert.equal(isPartialComposed, false);
});
