// The transforms with a third dimension or in percent of the element's size,
// apart from the entry (index.ts) and from transform.ts so a window's bundle
// carries their parser and matrices only when a sheet uses one: the module such
// a compiled sheet imports.

import { solidTransformGroups as groupsWith } from "#src/css/translate/transform/solid/solid-properties.js";
import { visualPlacementHost } from "#src/win2d/hosts/motion/visual-placement-host.js";

/** The group of 3D and sized transforms, hiding a back face with the element's composition visual. */
export function solidTransformGroups() {
  return groupsWith(visualPlacementHost);
}
