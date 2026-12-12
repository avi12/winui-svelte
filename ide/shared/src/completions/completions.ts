import { FluentGlyph } from "../../../../src/components/fluent-glyph.ts";
import { SystemFont } from "../../../../src/components/values/font-family-name.ts";
import { namedColors } from "../../../../src/css/parse/color/named-colors.ts";
import { installedFamilies } from "./font-families.ts";
import { MemberEnum } from "./member-context.ts";
import type { MemberEnumName } from "./member-context.ts";
import { fluentCodePoints, labelOf } from "./glyph-table.ts";
import { fontMarkdown, glyphMarkdown } from "winui-svelte-ide/previews/preview.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots.ts";
import type { Spot } from "winui-svelte-ide/previews/spots.ts";

interface Entry {
  label: string;
  insertText: string;
  detail: string;
  markdown: string | undefined;
  color: string | undefined;
}

function glyphEntries(foreground: string) {
  return [...fluentCodePoints()].map(([name, codePoint]) => ({
    label: name,
    insertText: name,
    detail: labelOf(codePoint),
    markdown: glyphMarkdown({
      codePoint,
      name,
      color: foreground
    }),
    color: undefined
  } satisfies Entry));
}

function colorEntries() {
  return [...namedColors].map(([name, hex]) => ({
    label: name,
    insertText: name,
    detail: `#${hex}`,
    markdown: undefined,
    color: `#${hex}`
  } satisfies Entry));
}

async function fontEntries(foreground: string) {
  return (await installedFamilies()).map(family => {
    const hasSpace = family.includes(" ");
    return {
      label: family,
      insertText: hasSpace ? `'${family}'` : family,
      detail: "installed font",
      markdown: fontMarkdown({
        family,
        color: foreground
      }),
      color: undefined
    } satisfies Entry;
  });
}

/**
 * What to offer in the value a spot sits in, each with the preview that shows beside it: the Fluent icons with their
 * glyph, the CSS color names with a swatch, the installed fonts with a line drawn in each.
 */
export async function entriesOf({ spot, foreground }: {
  spot: Spot;
  foreground: string;
}) {
  const isGlyph = spot.kind === SpotKind.GLYPH;
  if (isGlyph) {
    return glyphEntries(foreground);
  }

  const isColor = spot.kind === SpotKind.COLOR;
  if (isColor) {
    return colorEntries();
  }

  return fontEntries(foreground);
}

/**
 * The preview of an enum member, as the string form of the same value shows it; none for a name the enum lacks.
 */
export function memberPreviewOf({ enumName, key, foreground }: {
  enumName: MemberEnumName;
  key: string;
  foreground: string;
}) {
  if (enumName === MemberEnum.FLUENT_GLYPH) {
    const codePoint = Object.entries(FluentGlyph).find(([name]) => name === key)?.[1];
    return codePoint === undefined ? undefined : {
      detail: labelOf(codePoint),
      markdown: glyphMarkdown({
        codePoint,
        name: key,
        color: foreground
      })
    };
  }

  const family = Object.entries(SystemFont).find(([name]) => name === key)?.[1];
  const isFont = enumName === MemberEnum.SYSTEM_FONT && family !== undefined;
  return isFont ? {
    detail: family,
    markdown: fontMarkdown({
      family,
      color: foreground
    })
  } : undefined;
}
