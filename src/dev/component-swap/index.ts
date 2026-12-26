import { swapOfRuntime } from "./swap-of-runtime.ts";

/**
 * What the patched `hmr.js` of a Svelte runtime calls: the components a saved
 * one writes go on as they are.
 *
 * @param internals - The runtime's modules.
 */
export function componentSwap(internals: { readonly push: object }) {
  return swapOfRuntime({
    internals,
    isMoving: true
  });
}
