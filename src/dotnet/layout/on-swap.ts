/// <reference types="vite/client" />
import type { SWAPPED_EVENT } from "#src/vite/dev/runner.js";

// The dev runner's event; typed by it, so a rename there fails the type check here.
const SWAPPED: typeof SWAPPED_EVENT = "winui:swapped";

/**
 * Calls `listener` after the dev server has swapped a module, so a layout written in a plain
 * module lays out again; does nothing in a build.
 */
export function onModulesSwapped(listener: () => void) {
  import.meta.hot?.on(SWAPPED, listener);
  return () => import.meta.hot?.off(SWAPPED, listener);
}
