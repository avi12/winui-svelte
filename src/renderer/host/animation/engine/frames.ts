import type { EngineOptions, MotionState } from "./motion-types.ts";
import { render } from "./pose-layers.ts";
import { reportUiError } from "#src/runtime/ui-errors.js";

// One callback or animation that throws is reported, and the others of the
// frame still run: a throw used to end the frame there, so every animation
// stepped after it stopped moving and never finished.
function runReporting({ run, origin }: {
  run: () => void;
  origin: string;
}) {
  try {
    run();
    return true;
  } catch (error) {
    reportUiError({
      error,
      origin
    });
    return false;
  }
}

/** Steps what is running on each frame of the clock. */
export function createFrames({ clock, onFrame }: Pick<EngineOptions, "clock" | "onFrame">) {
  const steps = new Set<(now: number) => void>();
  const frameCallbacks = new Map<number, (time: number) => void>();
  const pendingRestores = new Set<MotionState>();
  let stopClock: (() => void) | null = null;
  let lastFrameId = 0;

  function frame() {
    const now = clock.now();
    const callbacks = [...frameCallbacks.values()];
    frameCallbacks.clear();
    for (const callback of callbacks) {
      runReporting({
        run: () => callback(now),
        origin: "an animation frame callback"
      });
    }

    // A step that threw would throw on every frame: it is dropped, reported once.
    for (const step of steps) {
      const isStepped = runReporting({
        run: () => step(now),
        origin: "an element animation"
      });
      if (!isStepped) {
        steps.delete(step);
      }
    }

    for (const state of pendingRestores) {
      render(state);
    }

    pendingRestores.clear();
    onFrame();
    const isIdle = steps.size === 0 && frameCallbacks.size === 0 && pendingRestores.size === 0;
    if (isIdle) {
      stopClock?.();
      stopClock = null;
    }
  }

  function ensureClock() {
    stopClock ??= clock.every(frame);
  }

  function restoreLater(state: MotionState) {
    pendingRestores.add(state);
    ensureClock();
  }

  function requestFrame(callback: (time: number) => void) {
    lastFrameId++;
    frameCallbacks.set(lastFrameId, callback);
    ensureClock();
    return lastFrameId;
  }

  return {
    steps,
    ensureClock,
    restoreLater,
    requestFrame,
    cancelFrame: (id: number) => frameCallbacks.delete(id)
  };
}
