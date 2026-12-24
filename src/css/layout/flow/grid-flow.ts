// `grid-auto-flow` on a grid whose children the build cannot count, apart from
// the entry (index.ts) so a window's bundle carries it only when a sheet has
// one: the module such a compiled sheet imports.

import { gridFlowGroups as groupsWith } from "#src/css/translate/layout/grid/grid-flow-properties.js";
import { nativeGridFlowHost } from "#src/win2d/hosts/grid-flow-host.js";

/** The groups of a grid the window fills. */
export function gridFlowGroups() {
  return groupsWith(nativeGridFlowHost);
}
