import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { readSticky, STICKY_TARGET } from "./sticky-write.ts";
import type { StickyInsets } from "./sticky-write.ts";

/** What a window does for `position: sticky`: the seam of the write handler, so it runs under `node --test`. */
export interface StickyHost {
  /** Holds the control at the insets of its scroll viewer; returns what lets it go. */
  pin(input: {
    control: object;
    insets: StickyInsets;
  }): () => void;
}

/**
 * The handler of the write `position: sticky` produces. It has no member of its
 * own (the position group lowers the declaration), so a window carries it and
 * Composition's expressions only when a sheet says sticky.
 */
export function stickyGroups(host?: StickyHost) {
  return [{
    members: [],
    lower: () => [],
    writes: {
      [STICKY_TARGET]({ control, value }) {
        const insets = readSticky(value);
        const isPinnable = host !== undefined && insets !== null;
        return isPinnable ? host.pin({
          control,
          insets
        }) : null;
      }
    }
  }] satisfies PropertyGroup[];
}
