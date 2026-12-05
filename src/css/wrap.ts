// `flex-wrap` on a <canvas>, apart from the entry (index.ts) so a window's
// bundle carries it only when a sheet wraps: the module such a compiled sheet imports.

import { wrapGroups as groupsWith } from "./translate/wrap-properties.ts";
import { nativeWrapHost } from "#src/win2d/wrap-host.js";

/** The group that places the children of a wrapping `<canvas>`. */
export function wrapGroups() {
  return groupsWith(nativeWrapHost);
}
