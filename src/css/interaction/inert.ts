// `interactivity: inert`, apart from the entry (index.ts) so a window's bundle
// carries it only when a sheet uses it.

import { inertGroups as groupsWith } from "#src/css/translate/interaction/inert-properties.js";
import { inertHost } from "#src/win2d/hosts/interaction/inert-host.js";

/** The group of `interactivity`, in a window. */
export function inertGroups() {
  return groupsWith(inertHost);
}
