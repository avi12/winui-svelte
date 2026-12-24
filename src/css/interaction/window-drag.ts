// `window-drag`, apart from the entry (index.ts) so a window's bundle carries
// it only when a sheet uses it.

import { windowDragGroups as groupsWith } from "#src/css/translate/interaction/window-drag-properties.js";
import { windowDragHost } from "#src/win2d/hosts/interaction/window-drag-host.js";

/** The group of `window-drag`, in a window. */
export function windowDragGroups() {
  return groupsWith(windowDragHost);
}
