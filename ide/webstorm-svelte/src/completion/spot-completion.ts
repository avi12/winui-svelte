import { cssColorNames } from "winui-svelte-ide/css/css-color.ts";
import { fluentCodePoints, labelOf } from "winui-svelte-ide/completions/glyph-table.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots.ts";
import type { Spot } from "winui-svelte-ide/previews/spots.ts";

import { memberCompletion } from "#src/completion/member-completion.ts";
import { glyphSvg, swatchSvg } from "#src/inlays/spot-svg.ts";
import { projectSpotAt } from "#src/spots/project-spots.ts";

function glyphItems({ spot, foreground }: { spot: Spot; foreground: string }) {
  return [...fluentCodePoints()].map(([name, codePoint]) => ({
    label: name,
    detail: labelOf(codePoint),
    image: {
      svg: glyphSvg({
        codePoint,
        color: foreground
      })
    },
    enrich: true,
    insertText: name,
    replaceStart: spot.start,
    replaceEnd: spot.end
  }));
}

function colorItems(spot: Spot) {
  return [...cssColorNames()].map(([name, hex]) => ({
    label: name,
    detail: `#${hex}`,
    image: {
      svg: swatchSvg(`#${hex}`)
    },
    enrich: true,
    insertText: name,
    replaceStart: spot.start,
    replaceEnd: spot.end
  }));
}

function fontItems({ spot, families }: { spot: Spot; families: readonly string[] }) {
  return families.map(family => ({
    label: family,
    detail: "installed font",
    fontFamily: family,
    insertText: family.includes(" ") ? `'${family}'` : family,
    replaceStart: spot.start,
    replaceEnd: spot.end
  }));
}

/**
 * What to offer in the value the caret is in: the Fluent icon names each with its icon and code point, the CSS color
 * names each with a swatch, the installed fonts each as a sample of itself, and after `FluentGlyph.` or `SystemFont.` the enum's members with the
 * same previews. Nothing outside such a value.
 */
export async function spotCompletion({
  text,
  path,
  offset,
  foreground,
  listFamilies
}: {
  text: string;
  path: string;
  offset: number;
  foreground: string;
  listFamilies: () => Promise<readonly string[]>;
}) {
  const members = await memberCompletion({
    text,
    path,
    offset,
    foreground
  });
  if (members !== undefined) {
    return members;
  }

  const spot = await projectSpotAt({
    text,
    path,
    offset
  });
  // A name (`{icon}`) is previewed by the value it stands for, never replaced by one
  const isReference = spot !== undefined && "isReference" in spot && spot.isReference === true;
  if (spot === undefined || isReference) {
    return [];
  }

  if (spot.kind === SpotKind.GLYPH) {
    return glyphItems({
      spot,
      foreground
    });
  }

  return spot.kind === SpotKind.COLOR
    ? colorItems(spot)
    : fontItems({
        spot,
        families: await listFamilies()
      });
}
