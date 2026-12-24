// CSS anchor positioning (`anchor-name`, `position-area`, `anchor()`), apart
// from the entry (index.ts) so a window's bundle carries it only when a sheet
// uses it: the module such a compiled sheet imports.

import { anchoredGroups as groupsWith } from "#src/css/translate/anchor/anchored/anchored-properties.js";
import { nativeAnchoredHost } from "#src/win2d/hosts/anchored-host.js";

/** The groups of an anchor and of what is placed by one. */
export function anchoredGroups() {
  return groupsWith(nativeAnchoredHost);
}
