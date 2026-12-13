import { cssColorNames } from "winui-svelte-ide/css/css-color.ts";
import { fluentCodePoints, labelOf } from "winui-svelte-ide/completions/glyph-table.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots.ts";
import type { Spot } from "winui-svelte-ide/previews/spots.ts";

import { fontRowDocs, valueAttributeAt, valueRowDocs } from "#src/completion/row-docs.ts";
import { memberCompletion } from "#src/completion/member-completion.ts";
import { glyphImage } from "#src/inlays/spot-svg.ts";
import { swatchSvg } from "winui-svelte-ide/previews/inline-svg.ts";
import { projectSpotAt } from "#src/spots/project-spots.ts";

function glyphItems({ spot, foreground, where }: { spot: Spot; foreground: string; where: Where }) {
  return [...fluentCodePoints()].map(([name, codePoint]) => ({
    label: name,
    detail: labelOf(codePoint),
    documentation: valueRowDocs({
      kind: SpotKind.GLYPH,
      name,
      detail: labelOf(codePoint),
      where
    }),
    image: glyphImage({
 codePoint,
 color: foreground
 }),
    enrich: true,
    insertText: name,
    replaceStart: spot.start,
    replaceEnd: spot.end
  }));
}

function colorItems({ spot, where }: { spot: Spot; where: Where }) {
  return [...cssColorNames()].map(([name, hex]) => ({
    label: name,
    detail: `#${hex}`,
    documentation: valueRowDocs({
      kind: SpotKind.COLOR,
      name,
      detail: `#${hex}`,
      where
    }),
    image: {
      svg: swatchSvg(`#${hex}`)
    },
    enrich: true,
    insertText: name,
    replaceStart: spot.start,
    replaceEnd: spot.end
  }));
}

// The fonts a FontIcon is drawn in: the icon fonts, then the WinUI default text font
const ICON_FONTS = ["Segoe Fluent Icons", "Segoe MDL2 Assets", "Segoe UI Symbol", "Symbol", "Segoe UI Variable"];
const RANKED_FIRST = 1;

type Where = ReturnType<typeof valueAttributeAt>;

function fontItems({ spot, families, where }: { spot: Spot; families: readonly string[]; where: Where }) {
  // The fonts that come first for the element the value is given to: the icon fonts for a FontIcon
  const ranked = new Set(where?.component === "FontIcon" ? ICON_FONTS : []);
  return [...new Set(families)].map(family => ({
    label: family,
    detail: "installed font",
    fontFamily: family,
    documentation: fontRowDocs({
      family,
      where
    }),
    // One row per font: the IDE's own row of a SystemFont name takes this one's sample and tail
    enrich: true,
    ...ranked.has(family) && {
      priority: RANKED_FIRST
    },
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

  const where = valueAttributeAt({
    text,
    offset
  });
  if (spot.kind === SpotKind.GLYPH) {
    return glyphItems({
      spot,
      foreground,
      where
    });
  }

  return spot.kind === SpotKind.COLOR
    ? colorItems({
        spot,
        where
      })
    : fontItems({
        spot,
        families: await listFamilies(),
        where
      });
}
