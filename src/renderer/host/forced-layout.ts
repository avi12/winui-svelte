// A layout the renderer forces (an animation measuring a control) runs inside
// Svelte's effects, and WinUI raises its change events synchronously during it.
// A bound prop may not be written there, so those writes wait for a microtask.

import { guarded } from "#src/runtime/ui-errors.js";

let depth = 0;

/**
 * Runs `action`, a layout the renderer forces.
 *
 * @param action - What forces the layout.
 */
export function duringForcedLayout(action: () => void) {
  depth++;
  try {
    action();
  } finally {
    depth--;
  }
}

/**
 * Runs `write` now, or in a microtask when a forced layout is running.
 *
 * @param write - A write to a bound prop.
 */
export function writeOutsideForcedLayout(write: () => void) {
  if (depth === 0) {
    write();
    return;
  }

  const guardedWrite = guarded({
    origin: "write of a bound prop after a forced layout",
    callback: write
  });
  queueMicrotask(guardedWrite);
}
