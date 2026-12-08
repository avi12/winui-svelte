// `right` and `bottom` on a canvas, apart from the entry (index.ts) and from
// position.ts so a window's bundle carries the measuring only when a sheet
// anchors: the module such a compiled sheet imports.

import { anchorGroups as groupsWith } from "#src/css/translate/anchor/anchor-properties.js";
import { nativeAnchorHost } from "#src/win2d/hosts/anchor-host.js";

/** The group that holds an absolute element to the right or bottom edge of its canvas. */
export function anchorGroups() {
  return groupsWith(nativeAnchorHost);
}
