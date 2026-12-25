import type { Part } from "./define-part.ts";
import { partsRegistry } from "./part-group.ts";
import { updateParts } from "./sync-parts.ts";
import { functionSignature } from "./wiring-signature.ts";
import { noteUnswappable } from "#src/dev/runtime/swap-report.js";

/** The name of the group `defineBackground({ parts })` runs. */
export const BACKGROUND_PARTS = "background";

/**
 * Called each time the background entry evaluates under `winui dev`: hands the
 * newest `parts` to the running group, and says so when `main` changed,
 * since a `main` that already ran is not run again.
 *
 * @param options - The entry's `parts` and `main`.
 */
export function trackBackground({ parts, main }: {
  readonly parts: readonly Part[];
  readonly main: ((...args: never[]) => unknown) | undefined;
}) {
  const registry = partsRegistry();
  const group = registry.groups.get(BACKGROUND_PARTS);
  if (group !== undefined) {
    updateParts({
      group,
      parts: () => parts
    });
  }

  const signature = functionSignature(main);
  const previous = registry.mains.get(BACKGROUND_PARTS);
  registry.mains.set(BACKGROUND_PARTS, signature);
  const isMainChanged = previous !== undefined && previous !== signature;
  if (isMainChanged) {
    noteUnswappable({
      subject: "main of the background",
      reason: "main changed and was not run again; what it does at start can move into a part"
    });
  }
}
