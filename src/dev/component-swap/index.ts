import { isSvelteInternals } from "./internals.ts";
import { fillComponentSwap } from "./slot.ts";
import { createComponentSwap } from "./swap.ts";

const begins = new WeakMap<object, ReturnType<typeof createComponentSwap>["begin"]>();
const refused = new WeakSet();

/**
 * The start of a component's mount for the Svelte runtime handed over, which
 * the patched `hmr.js` calls before each version mounts. The first call fills
 * the slot the runtime and compiled components reach.
 *
 * @param internals - The runtime's modules.
 * @returns `begin`; undefined, with one warning, for a runtime the package does not know, whose components swap without keeping state.
 */
export function componentSwap(internals: { readonly push: object }) {
  const { push } = internals;
  const known = begins.get(push);
  const isSettled = known !== undefined || refused.has(push);
  if (isSettled) {
    return known;
  }

  if (!isSvelteInternals(internals)) {
    refused.add(push);
    process.emitWarning("winui-svelte: this Svelte release's runtime has a shape the package does not know; a saved component starts its state over");
    return undefined;
  }

  const { slot, begin } = createComponentSwap(internals);
  fillComponentSwap({
    runtime: push,
    swap: slot
  });
  begins.set(push, begin);
  return begin;
}
