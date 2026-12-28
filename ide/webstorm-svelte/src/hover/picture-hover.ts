import { pictureAt } from "winui-svelte-ide/pictures/picture-resolve.ts";
import type { ResolvedPicture } from "winui-svelte-ide/pictures/picture-resolve.ts";

import { pictureHtml } from "#src/hover/picture-html.ts";

/** The larger picture, its name and size, under the pointer; a light or dark taskbar picture comes with its partner. */
export function pictureHover({ pictures, offset }: { pictures: ResolvedPicture[]; offset: number }) {
  const found = pictureAt({
    pictures,
    offset
  });
  if (found === undefined) {
    return null;
  }

  return {
    start: found.spot.start,
    end: found.spot.end,
    html: pictureHtml({
      resolved: pictures,
      target: found
    })
  };
}
