import { ANCHOR_TARGET, readAnchor } from "./anchor-write.ts";
import type { Anchor } from "./anchor-write.ts";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";

/** What a window does for `right` and `bottom`: the seam of the write handler, so it runs under `node --test`. */
export interface AnchorHost {
  /** Holds the control to the edges of its canvas; returns what lets it go. */
  anchor(input: {
    control: object;
    anchor: Anchor;
  }): () => void;
}

/**
 * The handler of the write `right` and `bottom` produce on an absolute element.
 * It has no member of its own (the position group lowers the declarations), so a
 * window carries it only when a sheet anchors.
 */
export function anchorGroups(host?: AnchorHost) {
  return [{
    members: [],
    lower: () => [],
    writes: {
      [ANCHOR_TARGET]({ control, value }) {
        const anchor = readAnchor(value);
        const isAnchorable = host !== undefined && anchor !== null;
        return isAnchorable ? host.anchor({
          control,
          anchor
        }) : null;
      }
    }
  }] satisfies PropertyGroup[];
}
