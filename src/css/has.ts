// `:has()` with a state, apart from the entry (index.ts) so a window's bundle
// carries it only when a sheet has such a selector: the module such a compiled
// sheet imports.

import { ElementHas } from "./runtime/has.ts";
import { provideHas } from "#src/css/runtime/runtime.js";

/** Gives the runtime the stateful `:has()`. It adds no property. */
export function hasGroups() {
  provideHas(input => new ElementHas(input));
  return [];
}
