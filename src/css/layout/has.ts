// A selector that asks for another element's state, apart from the entry
// (index.ts) so a window's bundle carries it only when a sheet has one: the
// module such a compiled sheet imports.

import { elementHasOf } from "#src/css/runtime/queries/has.js";
import { withVisualParents } from "#src/css/runtime/queries/visual-parent.js";
import { provideHas } from "#src/css/runtime/runtime.js";

/** Gives the runtime the selectors that ask for another element's state (`.list:hover .item`, `:has(:checked)`). It adds no property. */
export function hasGroups() {
  provideHas(({ native, ...input }) => elementHasOf({
    ...input,
    native: withVisualParents(native)
  }));
  return [];
}
