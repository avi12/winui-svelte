import { previewOfSpot } from "winui-svelte-ide/previews/spot-preview.ts";

import { markdownToHtml } from "#src/language/markdown-html.ts";
import { projectSpotAt } from "#src/spots/project-spots.ts";

/** The icon, the swatch or the font sample of the glyph, color or font family under the pointer. */
export async function spotHover({
  text,
  path,
  offset,
  foreground
}: {
  text: string;
  path: string;
  offset: number;
  foreground: string;
}) {
  const spot = await projectSpotAt({
    text,
    path,
    offset
  });
  const markdown =
    spot === undefined
      ? undefined
      : previewOfSpot({
          spot,
          foreground
        });
  if (spot === undefined || markdown === undefined) {
    return null;
  }

  return {
    start: spot.start,
    end: spot.end,
    html: markdownToHtml(markdown)
  };
}
