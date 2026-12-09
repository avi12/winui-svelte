// `position: sticky` of the CSS part, apart from the entry (index.ts) and from
// position.ts so a window's bundle carries Composition's expressions only when a
// sheet says sticky: the module such a compiled sheet imports.

import { stickyGroups as groupsWith } from "#src/css/translate/sticky/sticky-properties.js";
import { nativeStickyHost } from "#src/win2d/hosts/sticky-host.js";

/** The group that holds a `position: sticky` element with Composition expressions. */
export function stickyGroups() {
  return groupsWith(nativeStickyHost);
}
