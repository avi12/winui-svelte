import { createSubscriber } from "svelte/reactivity";
import { closureSlot, isSameModule } from "#src/dev/runtime/closure-slot.js";
import type { ClosureSlot } from "#src/dev/runtime/closure-slot.js";

// What the effects that made a closure of a module subscribe to: one per module, made on first use.
let subscribersByFile: Map<string, () => void> | undefined;

function subscriberOf({ file, slot }: {
  file: string;
  slot: ClosureSlot;
}) {
  subscribersByFile ??= new Map();
  const existing = subscribersByFile.get(file);
  if (existing !== undefined) {
    return existing;
  }

  const created = createSubscriber(update => slot.onSwap(modules => {
    const isSwapped = modules.some(module => isSameModule({
      first: module,
      second: file
    }));
    if (isSwapped) {
      update();
    }
  }));
  subscribersByFile.set(file, created);
  return created;
}

/**
 * Under the dev server, makes the effect running now run again once the module
 * that wrote `handler` swaps. An `@attach` expression is evaluated in such an
 * effect, so `{@attach trackPart(part)}` calls the new `trackPart` and puts its
 * attachment in place of the old one, whose cleanup runs: code that ran once at
 * mount takes an edit like the rest. A closure kept elsewhere (a listener added
 * by the old attachment) goes with that cleanup. Does nothing for a function the
 * hot swap did not make, so nothing in a build.
 *
 * @param handler - The function handed to `control` and its kin.
 */
export function rerunOnSwap(handler: object) {
  const slot = closureSlot();
  const file = slot?.origins.get(handler);
  const isSwappable = slot !== undefined && file !== undefined;
  if (!isSwappable) {
    return;
  }

  subscriberOf({
    file,
    slot
  })();
}
