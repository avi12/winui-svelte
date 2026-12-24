// How an element is scrolled into view (`scroll-margin`, `scroll-padding`,
// `scroll-behavior`, `scroll-initial-target`), apart from the entry (index.ts)
// so a window's bundle carries it only when a sheet uses it.

import { intoViewGroups as groupsWith } from "#src/css/translate/scroll/scroller/into-view-properties.js";
import { intoViewHost } from "#src/win2d/hosts/motion/into-view-host.js";

/** The group of the properties that say how an element is scrolled into view, in a window. */
export function intoViewGroups() {
  return groupsWith(intoViewHost);
}
