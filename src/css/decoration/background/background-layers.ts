// The painter of a background in layers, apart from the group that reads it
// (background.ts) so a window's bundle carries Win2D only when a sheet has tiles,
// several layers, a blend mode or a size only the element's own settles.

import { bringPainter, imageFiles } from "#src/css/decoration/background/background-files.js";
import { createLayersHost } from "#src/css/paint/layers-host.js";
import { backgroundLayerGroups as groupsWith } from "#src/css/translate/paint/background/background-group.js";

/** The group that paints a background in layers. */
export function backgroundLayerGroups() {
  bringPainter();
  return groupsWith(createLayersHost(imageFiles()));
}
