import { PictureState } from "winui-svelte-ide/pictures/picture-load.ts";
import { backgroundOf } from "winui-svelte-ide/pictures/picture-resolve.ts";
import type { ResolvedPicture } from "winui-svelte-ide/pictures/picture-resolve.ts";
import { pictureTables } from "winui-svelte-ide/picture-sources/picture-spec.ts";
import { PLACEHOLDER_SVG } from "winui-svelte-ide/pictures/picture-image.ts";

import { imageOfDataUri } from "#src/language/picture-image.ts";

function imageOf({ picture, spot }: ResolvedPicture) {
  const isShown = picture.state === PictureState.SHOWN && picture.dataUri !== undefined;
  const shown = isShown
    ? imageOfDataUri({
        dataUri: picture.dataUri ?? "",
        background: backgroundOf(spot.variant)
      })
    : undefined;
  return shown ?? { svg: PLACEHOLDER_SVG };
}

/** The picture before the path of each one a file names, the grey frame with a cross where there is none to show. */
export function pictureInlays(pictures: ResolvedPicture[]) {
  const size = pictureTables.limits.inlineSize;
  return pictures.map(entry => ({
    offset: entry.spot.start,
    image: imageOf(entry),
    width: size,
    height: size,
    tooltip: entry.picture.name
  }));
}
