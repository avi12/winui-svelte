import type { EngineOptions, MotionState } from "./motion-types.ts";
import { render } from "./pose-layers.ts";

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
      callback(now);
    }

    for (const step of steps) {
      step(now);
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
