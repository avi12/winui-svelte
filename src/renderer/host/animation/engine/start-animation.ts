import { waitForPresence } from "#src/renderer/host/animation/presence.js";
import type { AnimateOptions, ElementAnimationHandle, EngineOptions, Layer, MotionNode, MotionState } from "./motion-types.ts";
import type { Keyframe, Pose } from "#src/renderer/host/animation/keyframes.js";
import type { createFrames } from "./frames.ts";
import { poseAt, readKeyframe, touchedFields } from "#src/renderer/host/animation/keyframes.js";
import { addLayer, removeLayer, render, withoutBlur } from "./pose-layers.ts";
import { accumulatePose, CompositeOperation, compositePose, IterationCompositeOperation, readComposite, readIterationComposite } from "#src/renderer/host/values/composite.js";
import { keepsMotion } from "#src/renderer/host/animation/motion-preference.js";
import { endTime, positionAt, progressAt, resolveTiming } from "#src/renderer/host/animation/animation-timing.js";
import { PlayState } from "./motion-types.ts";
import { controlOf } from "./field-access.ts";
import { isComposable, startComposedMotion } from "./composition-motion.ts";

/** Starts an animation of an element. */
export function startAnimation({ state, node, keyframes, options, clock, frames, isMotionReduced, hasBlur, warnOnce, nextOrder }: {
  state: MotionState;
  node: MotionNode;
  keyframes: Keyframe[];
  options: AnimateOptions;
  clock: EngineOptions["clock"];
  frames: ReturnType<typeof createFrames>;
  isMotionReduced: EngineOptions["isMotionReduced"];
  hasBlur: boolean;
  warnOnce: (properties: string[]) => void;
  nextOrder: () => number;
}) {
        const readings = keyframes.map(keyframe => {
    const reading = readKeyframe(keyframe);
    return hasBlur ? reading : withoutBlur(reading);
  });
  warnOnce(readings.flatMap(reading => reading.unsupported));
  const poses = readings.map(reading => reading.pose);
  const frameComposites = keyframes.map(keyframe => readComposite(keyframe["composite"]));
  let composite = readComposite(options.composite) ?? CompositeOperation.REPLACE;
  let iterationComposite: IterationCompositeOperation = readIterationComposite(options.iterationComposite);
  // The iterations gone by at the moment shown.
  let iteration = 0;
  // How far through the keyframes it is; null while it shows nothing.
  let progress: number | null = null;
  const isSkipped = isMotionReduced() && !keepsMotion(node);
  function resolve(input: AnimateOptions) {
    const resolved = resolveTiming(input);
    return isSkipped ? {
      ...resolved,
      duration: 0,
      delay: 0,
      endDelay: 0
    } : resolved;
  }

  let timing = resolve(options);
  let playState: PlayState = PlayState.IDLE;
  let rate = 1;
  // The animation's time while it is paused or finished; running, it is the anchor plus what the clock has moved.
  let held: number | null = null;
  let anchorTime = 0;
  let anchorAt = 0;
  let stopComposed: (() => void) | null = null;
  // Set while it waits for its window's next frame, as the web's pending play does.
  let stopWaiting: (() => void) | null = null;

  function timeNow() {
    return held ?? anchorTime + (clock.now() - anchorAt) * rate;
  }

  function isAtEnd(time: number) {
    return rate > 0 ? time >= endTime(timing) : rate < 0 && time <= 0;
  }

  function show(time: number) {
    progress = progressAt({
      timing,
      time
    });
    iteration = positionAt({
      timing,
      time
    })?.iteration ?? 0;
    render(state);
  }

  // Each keyframe joins the underlying values first, then the two around the moment blend.
  function sample(underlying: Pose) {
    const shownAt = progress;
    const isSilent = shownAt === null;
    if (isSilent) {
      return {};
    }

    const isAccumulating = iterationComposite === IterationCompositeOperation.ACCUMULATE && iteration > 0 &&
      Number.isFinite(iteration);
    const final = poses.at(-1) ?? {};
    const iterationPoses = isAccumulating ? poses.map(pose => accumulatePose({
      pose,
      final,
      times: iteration
    })) : poses;
    const isReplacing = frameComposites.every(own => (own ?? composite) === CompositeOperation.REPLACE);
    return poseAt({
      poses: isReplacing ? iterationPoses : iterationPoses.map((pose, i) => compositePose({
        underlying,
        pose,
        operation: frameComposites[i] ?? composite
      })),
      progress: shownAt
    });
  }

  // Hands the fields the composition thread runs back to the UI thread.
  function release() {
    for (const field of layer.fields) {
      const isOwn = state.composed.get(field) === release;
      if (isOwn) {
        state.composed.delete(field);
      }
    }

    stopComposed?.();
    stopComposed = null;
  }

  // An animation that starts takes its fields from any the composition thread
  // runs, so the UI thread writes them again. From its start at the normal
  // rate, an animation the composition thread can run is run there, so that a
  // busy UI thread does not stall it; the UI thread keeps its clock for the
  // events and the end.
  function compose(time: number) {
    for (const field of layer.fields) {
      state.composed.get(field)?.();
    }

    const isFromStart = time === 0 && rate === 1 && !isSkipped;
    const isReplacing = composite === CompositeOperation.REPLACE &&
      frameComposites.every(own => (own ?? composite) === CompositeOperation.REPLACE);
    const control = controlOf(state);
    const isCandidate = isFromStart && isReplacing && control !== null && isComposable({
      poses,
      fields: layer.fields,
      timing
    });
    if (!isCandidate) {
      return;
    }

    stopComposed = startComposedMotion({
      control,
      poses,
      fields: layer.fields,
      timing
    });
    const isComposed = stopComposed !== null;
    if (isComposed) {
      for (const field of layer.fields) {
        state.composed.set(field, release);
      }
    }
  }

  function stopWaitingForPresence() {
    stopWaiting?.();
    stopWaiting = null;
  }

  // Its time starts with the frame its window shows next: the start pose is
  // on that frame, and the frames after it move on from there.
  function start(time: number) {
    stopWaiting = null;
    held = null;
    anchorTime = time;
    anchorAt = clock.now();
    frames.steps.add(step);
    frames.ensureClock();
    compose(time);
  }

  function run(time: number) {
    release();
    stopWaitingForPresence();
    playState = PlayState.RUNNING;
    const isLayered = state.layers.includes(layer);
    if (!isLayered) {
      addLayer({
        state,
        layer
      });
    }

    held = time;
    show(time);
    stopWaiting = waitForPresence({
      node,
      onPresent: () => start(time)
    });
    const isWaiting = stopWaiting !== null;
    if (!isWaiting) {
      start(time);
    }
  }

  function hold({ time, next }: {
    time: number;
    next: PlayState;
  }) {
    release();
    stopWaitingForPresence();
    held = time;
    playState = next;
    frames.steps.delete(step);
    const isActive = progressAt({
      timing,
      time
    }) !== null;
    if (isActive) {
      show(time);
      return;
    }

    removeLayer({
      state,
      layer,
      restoreLater: frames.restoreLater
    });
  }

  function settle() {
    hold({
      time: rate > 0 ? endTime(timing) : 0,
      next: PlayState.FINISHED
    });
    animation.onfinish?.();
  }

  function step() {
    const time = timeNow();
    const isDone = isAtEnd(time);
    if (isDone) {
      settle();
      return;
    }

    show(time);
  }

  function startTime() {
    return rate < 0 ? endTime(timing) : 0;
  }

  function playFrom(time: number) {
    const isRestart = isAtEnd(time);
    run(isRestart ? startTime() : time);
  }

  function repaint() {
    const isShown = playState !== PlayState.IDLE;
    if (isShown) {
      show(timeNow());
    }
  }

  const animation: ElementAnimationHandle = {
    onfinish: null,
    oncancel: null,
    get playState() {
      return playState;
    },
    get currentTime() {
      return playState === PlayState.IDLE ? null : timeNow();
    },
    set currentTime(time: number | null) {
      const isUnset = time === null || playState === PlayState.IDLE;
      if (isUnset) {
        return;
      }

      const isRunning = playState === PlayState.RUNNING;
      if (isRunning) {
        run(time);
        return;
      }

      hold({
        time,
        next: PlayState.PAUSED
      });
    },
    get playbackRate() {
      return rate;
    },
    set playbackRate(next: number) {
      const isChanged = next !== rate;
      if (isChanged) {
        release();
      }

      const isRunning = playState === PlayState.RUNNING;
      if (isRunning) {
        anchorTime = timeNow();
        anchorAt = clock.now();
      }

      rate = next;
    },
    get timing() {
      return timing;
    },
    get composite() {
      return composite;
    },
    set composite(next: CompositeOperation) {
      release();
      composite = next;
      repaint();
    },
    get iterationComposite() {
      return iterationComposite;
    },
    set iterationComposite(next: IterationCompositeOperation) {
      release();
      iterationComposite = next;
      repaint();
    },
    play() {
      const isRunning = playState === PlayState.RUNNING && !isAtEnd(timeNow());
      if (isRunning) {
        return;
      }

      playFrom(playState === PlayState.IDLE ? startTime() : held ?? timeNow());
    },
    pause() {
      const isIdle = playState === PlayState.IDLE;
      const isPaused = playState === PlayState.PAUSED;
      if (isPaused) {
        return;
      }

      if (isIdle) {
        run(startTime());
      }

      hold({
        time: timeNow(),
        next: PlayState.PAUSED
      });
    },
    finish() {
      const isIdle = playState === PlayState.IDLE;
      const isFinished = playState === PlayState.FINISHED;
      const isStuck = rate === 0 || isIdle || isFinished;
      if (isStuck) {
        return;
      }

      settle();
    },
    cancel() {
      const isIdle = playState === PlayState.IDLE;
      if (isIdle) {
        return;
      }

      release();
      stopWaitingForPresence();
      playState = PlayState.IDLE;
      held = null;
      frames.steps.delete(step);
      removeLayer({
        state,
        layer,
        restoreLater: frames.restoreLater
      });
      animation.oncancel?.();
    },
    reverse() {
      animation.playbackRate = -rate;
      animation.play();
    },
    updateTiming(input) {
      release();
      timing = resolve({
        ...timing,
        ...input
      });
      const isShown = playState !== PlayState.IDLE;
      if (isShown) {
        show(timeNow());
      }
    }
  };
  const layer: Layer = {
    fields: touchedFields(poses),
    animation,
    order: nextOrder(),
    sample
  };

  animation.play();
  return animation;
}
