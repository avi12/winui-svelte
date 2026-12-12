import { cssColorOf } from "winui-svelte-ide/css/css-color.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots.ts";

import { firstPerLine } from "#src/gutter/gutter-lines.ts";
import { projectSpots } from "#src/spots/project-spots.ts";

function isHexColor(color: string): color is `#${string}` {
  return color.startsWith("#");
}

/**
 * The literal colors a file of the library writes in its markup and scripts (a color prop, a style directive or
 * attribute, a typed script value), each with a square in the gutter that opens the IDE's color picker; a stylesheet
 * and a style block are left to WebStorm, which squares their colors itself, and a name bound to a value gets none,
 * since a pick would overwrite the name. One a line, as WebStorm shows its own.
 */
export async function colorGutter({ text, path }: { text: string; path: string }) {
  const spots = await projectSpots({
    text,
    path
  });
  const colors = spots.flatMap(spot => {
    const isReference = "isReference" in spot && spot.isReference === true;
    const isLiteral = spot.kind === SpotKind.COLOR && !isReference;
    const css = isLiteral ? cssColorOf(spot.text) : undefined;
    return css !== undefined && isHexColor(css)
      ? [
          {
            offset: spot.start,
            start: spot.start,
            end: spot.end,
            color: css
          }
        ]
      : [];
  });
  return firstPerLine({
    text,
    marks: colors
  }).map(({ mark: { start, end, color } }) => ({
    start,
    end,
    color
  }));
}
