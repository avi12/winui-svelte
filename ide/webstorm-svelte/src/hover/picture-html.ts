import { PictureState } from "winui-svelte-ide/pictures/picture-load.ts";
import { backgroundOf, hoverGroup } from "winui-svelte-ide/pictures/picture-resolve.ts";
import type { ResolvedPicture } from "winui-svelte-ide/pictures/picture-resolve.ts";
import { pictureCaption } from "winui-svelte-ide/pictures/picture-image.ts";
import { pictureTables } from "winui-svelte-ide/picture-sources/picture-spec.ts";

import { escapeHtml } from "#src/language/markdown-html.ts";

function lineOf({ entry, theme }: { entry: ResolvedPicture; theme: string }) {
  const { picture, spot } = entry;
  const isShown = picture.state === PictureState.SHOWN && picture.dataUri !== undefined;
  if (!isShown) {
    const lookedIn = picture.candidates.length > 0 ? `, looked in ${picture.candidates.join(", ")}` : "";
    return `<p><b>${escapeHtml(picture.name)}</b>${escapeHtml(theme)}: ${escapeHtml(`${picture.note}${lookedIn}`)}</p>`;
  }

  const background = backgroundOf(spot.variant);
  const style = background === undefined ? "" : ` style="background-color:${background}"`;
  const caption =
    picture.size === undefined
      ? picture.name
      : pictureCaption({
          name: picture.name,
          size: picture.size,
          byteSize: picture.byteSize
        });
  return (
    `<p><span${style}><img src="${picture.dataUri}" height="${pictureTables.limits.hoverSize}"></span></p>` +
    `<p>${escapeHtml(caption)}${escapeHtml(theme)}</p>`
  );
}

/** The popup of one picture: itself and, for a light or dark taskbar picture, its partner on its own background. */
export function pictureHtml({ resolved, target }: { resolved: ResolvedPicture[]; target: ResolvedPicture }) {
  return hoverGroup({
    resolved,
    target
  })
    .map(line => lineOf(line))
    .join("");
}
