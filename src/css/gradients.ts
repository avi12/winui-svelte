// The gradient backgrounds of the CSS part, apart from the entry (index.ts)
// so a window's bundle carries their parser only when a sheet uses one: the
// module a compiled sheet imports when it has a `background-image`.

import { nativeGradientHost } from "./paint/gradient-host.ts";
import { gradientGroups as groupsWith } from "./translate/background-properties.ts";

/** The group of `background-image`, painting px gradients from the element's size. */
export function gradientGroups() {
  return groupsWith(nativeGradientHost);
}
