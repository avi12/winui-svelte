import { ICON_FONTS } from "winui-svelte-ide/project/project-files.ts";
import { codePointOf } from "winui-svelte-ide/completions/glyph-table.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots.ts";
import { previewOfSpot } from "winui-svelte-ide/previews/spot-preview.ts";
import { spotKindDoc } from "winui-svelte-ide/previews/value-kinds/value-kind-docs.ts";

import { readImage } from "intellij-svelte/ide";

import { markdownToHtml } from "#src/language/markdown-html.ts";
import { projectSpotAt } from "#src/spots/project-spots.ts";
import { valueDocsHtml } from "#src/hover/value-docs.ts";

const [ICON_FAMILY] = ICON_FONTS;
const PREVIEW_HEIGHT = 64;
const SVG_PICTURE = /\(data:image\/svg\+xml;base64,[^)]+\)/u;

async function pictureOf({ codePoint, foreground }: { codePoint: number; foreground: string }) {
  try {
    return await readImage({
      source: {
        glyph: {
          fontFamily: ICON_FAMILY,
          codePoint,
          color: foreground
        }
      },
      height: PREVIEW_HEIGHT
    });
  } catch {
    return null;
  }
}

// The popup shows only an <img>, which draws no text in a font, so the glyph goes in as a raster picture
async function rasterGlyph({ markdown, codePoint, foreground }: { markdown: string; codePoint: number; foreground: string }) {
  const picture = await pictureOf({
    codePoint,
    foreground
  });
  const png = picture !== null && "png" in picture.image ? picture.image.png : undefined;
  return png === undefined ? markdown : markdown.replace(SVG_PICTURE, `(data:image/png;base64,${png})`);
}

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
  const preview =
    spot === undefined
      ? undefined
      : previewOfSpot({
          spot,
          foreground
        });
  if (spot === undefined || preview === undefined) {
    return null;
  }

  const codePoint = spot.kind === SpotKind.GLYPH ? codePointOf(spot.text) : undefined;
  const markdown = codePoint === undefined
    ? preview
    : await rasterGlyph({
        markdown: preview,
        codePoint,
        foreground
      });

  return {
    start: spot.start,
    end: spot.end,
    html: `${markdownToHtml(markdown)}${valueDocsHtml(spotKindDoc(spot.kind))}`
  };
}
