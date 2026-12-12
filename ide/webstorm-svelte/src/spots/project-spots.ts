import { asStyleBlock, isStyleFile } from "winui-svelte-ide/css/style-file.ts";
import { spotAt, SpotKind, spotsOf, styleBlockSpots } from "winui-svelte-ide/previews/spots.ts";

import { useProjectTypeScript } from "#src/language/project-typescript.ts";
import { blankFamilySpot } from "#src/spots/blank-family-spot.ts";

/**
 * The glyphs, colors and font families a file of a project that depends on the library writes as values: the
 * shared spots of the markup, and the font families of its `<style>` rules (and of a CSS file) (the CSS support of the IDE already draws
 * the colors there).
 */
export async function projectSpots({ text, path }: { text: string; path: string }) {
  const isSheet = isStyleFile(path);
  if (isSheet) {
    const block = asStyleBlock(text);
    return styleBlockSpots(block.text)
      .filter(spot => spot.kind === SpotKind.FONT)
      .map(spot => ({
        ...spot,
        start: spot.start - block.shift,
        end: spot.end - block.shift
      }));
  }

  useProjectTypeScript(path);
  const markup = await spotsOf({
    text,
    file: path
  });
  const rules = styleBlockSpots(text).filter(spot => spot.kind === SpotKind.FONT);
  return [...markup, ...rules];
}

/** The spot the offset is in, among everything `projectSpots` finds, or the blank a family is about to be typed in. */
export async function projectSpotAt({ text, path, offset }: { text: string; path: string; offset: number }) {
  const found = spotAt({
    spots: await projectSpots({
      text,
      path
    }),
    offset
  });
  return (
    found ??
    blankFamilySpot({
      text,
      offset
    })
  );
}
