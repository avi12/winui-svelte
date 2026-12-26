import { isSvelteInternals } from "./internals.ts";
import { fillComponentSwap } from "./slot.ts";
import { createComponentSwap } from "./swap.ts";

const swaps = new WeakMap<object, Pick<ReturnType<typeof createComponentSwap>, "begin" | "render" | "update">>();
const refused = new WeakSet();

/**
 * What the patched `hmr.js` of a Svelte runtime calls: `update` with each
 * version of a component, `render` before one is made, and `begin` before each
 * version of it mounts. The first call fills the slot the runtime and compiled
 * components reach.
 *
 * @param options - The runtime's modules, and whether the components in a saved one move or are made again with their state.
 * @returns The functions; undefined, with one warning, for a runtime the package does not know, whose components swap without keeping state.
 */
export function swapOfRuntime({ internals, isMoving }: {
  readonly internals: { readonly push: object };
  readonly isMoving: boolean;
}) {
  const { push } = internals;
  const known = swaps.get(push);
  const isSettled = known !== undefined || refused.has(push);
  if (isSettled) {
    return known;
  }

  if (!isSvelteInternals(internals)) {
    refused.add(push);
    process.emitWarning("winui-svelte: this Svelte release's runtime has a shape the package does not know; a saved component starts its state over");
    return undefined;
  }

  const { slot, ...swap } = createComponentSwap({
    svelte: internals,
    isMoving
  });
  fillComponentSwap({
    runtime: push,
    swap: slot
  });
  swaps.set(push, swap);
  return swap;
}
