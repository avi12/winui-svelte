// Backgrounds of the CSS part beyond one plain gradient, apart from the entry
// (index.ts) so a window's bundle carries them only when a sheet uses one: the
// module a compiled sheet imports when it has an image file, a size, a position,
// a repeat or several layers.

import { imageFiles } from "#src/css/decoration/background/background-files.js";
import type { SheetPlace } from "#src/css/paint/image-files.js";
import { backgroundGroups as groupsWith } from "#src/css/translate/paint/background/background-group.js";

/** The group of the `background` longhands; `place` is where the sheet that asks for it is, for the files it names. */
export function backgroundGroups(place?: SheetPlace) {
  return groupsWith(imageFiles(place));
}
