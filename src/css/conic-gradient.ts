// The painter of a conic `background-image`, apart from the gradient entry
// (gradients.ts) so a window's bundle carries it only when a sheet has a conic
// gradient: the module such a compiled sheet imports.

import { nativeConicHost } from "./paint/conic-host.ts";
import { conicGradientGroups as groupsWith } from "./translate/conic-properties.ts";

/** The group that paints a conic `background-image` from a bitmap. */
export function conicGradientGroups() {
  return groupsWith(nativeConicHost);
}
