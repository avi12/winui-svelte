// The timing function and delay of a transition of a transform, apart from the
// entry (index.ts) and from transform.ts so a window's bundle carries them only
// when a sheet eases one.

import { easedTransitionGroups as groupsWith } from "#src/css/translate/animation/transition/eased-transition.js";
import { easedTransitionHost } from "#src/win2d/hosts/motion/eased-transition-host.js";

/** The group that eases transitions of a transform, in a window. */
export function easedTransitionGroups() {
  return groupsWith(easedTransitionHost);
}
