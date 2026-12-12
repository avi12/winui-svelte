import { cssColorOf } from "winui-svelte-ide/css/css-color.ts";
import { codePointOf } from "winui-svelte-ide/completions/glyph-table.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots.ts";
import type { Spot } from "winui-svelte-ide/previews/spots.ts";

import { projectSpots } from "#src/spots/project-spots.ts";
import { fontSvg, glyphSvg, swatchSvg } from "#src/inlays/spot-svg.ts";

const FONT_SAMPLE_WIDTH = 22;
const FONT_SAMPLE_HEIGHT = 16;

function inlayOf({ spot, foreground }: { spot: Spot; foreground: string }) {
  const isGlyph = spot.kind === SpotKind.GLYPH;
  if (isGlyph) {
    const codePoint = codePointOf(spot.text);
    return codePoint === undefined
      ? []
      : [
          {
            offset: spot.start,
            image: {
              svg: glyphSvg({
                codePoint,
                color: foreground
              })
            },
            tooltip: spot.text
          }
        ];
  }

  const isFont = spot.kind === SpotKind.FONT;
  if (isFont) {
    return [
      {
        offset: spot.start,
        image: {
          svg: fontSvg({
            family: spot.text,
            color: foreground
          })
        },
        width: FONT_SAMPLE_WIDTH,
        height: FONT_SAMPLE_HEIGHT,
        tooltip: spot.text
      }
    ];
  }

  const isColor = spot.kind === SpotKind.COLOR;
  const css = isColor ? cssColorOf(spot.text) : undefined;
  return css === undefined
    ? []
    : [
        {
          offset: spot.start,
          image: {
            svg: swatchSvg(css)
          },
          tooltip: css
        }
      ];
}

/** The icon before every Fluent glyph name, the swatch before every color and the sample before every font family a file of the library writes. */
export async function spotInlays({ text, path, foreground }: { text: string; path: string; foreground: string }) {
  const spots = await projectSpots({
    text,
    path
  });
  return spots.flatMap(spot =>
    inlayOf({
      spot,
      foreground
    })
  );
}
