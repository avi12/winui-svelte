// The scroll and style states of containers of the CSS part, apart from the
// entry (index.ts) so a window's bundle carries them only when a sheet has an
// `@container scroll-state(...)` or `style(...)` rule: the module a compiled
// sheet imports then.

import { containerStateGroups as groupsWith } from "#src/css/runtime/queries/container-state-group.js";
import { nativeSnapHost } from "#src/win2d/hosts/snap-host.js";

/** Gives the runtime the scroll and style states of containers. It adds no property. */
export function containerStateGroups() {
  return groupsWith(nativeSnapHost);
}
