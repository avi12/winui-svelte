// `flex-wrap` on a <canvas>, apart from the entry (index.ts) so a window's
// bundle carries it only when a sheet wraps: the module such a compiled sheet imports.

import { wrapGroups as groupsWith } from "#src/css/translate/wrap/wrap-properties.js";
import { nativeWrapHost } from "#src/win2d/hosts/wrap-host.js";

/** The group that places the children of a wrapping `<canvas>`. */
export function wrapGroups() {
  return groupsWith(nativeWrapHost);
}
