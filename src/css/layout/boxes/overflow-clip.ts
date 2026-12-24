// `overflow: hidden` on an element that does not scroll, apart from the entry
// (index.ts) so a window's bundle carries it only when a sheet clips: the
// module such a compiled sheet imports.

import { overflowClipGroups as groupsWith } from "#src/css/translate/layout/sizing/overflow-clip-properties.js";
import { nativeOverflowClipHost } from "#src/win2d/hosts/overflow-clip-host.js";

/** The group that clips what overflows an element. */
export function overflowClipGroups() {
  return groupsWith(nativeOverflowClipHost);
}
