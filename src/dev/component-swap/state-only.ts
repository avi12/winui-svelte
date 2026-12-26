import { swapOfRuntime } from "./swap-of-runtime.ts";

/**
 * As `componentSwap` of `index.ts`, for an app whose `winui.config.ts` says
 * `dev.componentMoves: false`: the components a saved one writes are made
 * again, with their state.
 *
 * @param internals - The runtime's modules.
 */
export function componentSwap(internals: { readonly push: object }) {
  return swapOfRuntime({
    internals,
    isMoving: false
  });
}
