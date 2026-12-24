// The shape properties of the CSS part, apart from the entry (index.ts) so a
// window's bundle carries their parser only when a sheet uses one: the module a
// compiled sheet imports when it has a `fill`, a `stroke-dasharray` and the like.

import { shapeGroups as groupsWith } from "#src/css/translate/shape/svg/shape-properties.js";
import { doubleCollection } from "#src/renderer/host/values/values.js";

/** The groups of the shape properties, with WinUI's own list for the dashes. */
export function shapeGroups() {
  return groupsWith(doubleCollection);
}
