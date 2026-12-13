import raw from "../../../webstorm/src/main/resources/winui-ide-data.json" with { type: "json" };
import { FluentGlyph } from "../../../../src/components/fluent-glyph.ts";
import { SystemFont } from "../../../../src/components/values/font-family-name.ts";
import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import type { DocContext, SymbolDoc } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { LEARN_PAGES, learnApiUrl, TYPOGRAPHY_FONTS } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { z } from "zod";

const CODE_POINT_RADIX = 16;
const CODE_POINT_DIGITS = 4;
const enumsSchema = z.object({
  enums: z.array(
    z.object({
      name: z.string(),
      type: z.string().optional(),
      page: z.string().optional(),
      members: z.array(
        z.object({
          name: z.string(),
          description: z.string().optional()
        })
      )
    })
  )
});
let enums: Map<string, {
  type: string | undefined;
  page: string | undefined;
  members: Map<string, string | undefined>;
}> | undefined;

function enumOf(enumName: string) {
  enums ??= new Map(
    enumsSchema.parse(raw).enums.map(each => [each.name, {
      type: each.type,
      page: each.page,
      members: new Map(each.members.map(member => [member.name, member.description]))
    }])
  );
  return enums.get(enumName);
}

/** The page that documents a closed set (`TextReadingOrder`): its WinRT type's Learn page, else the page its own entry names. */
export function enumLearnLink(enumName: string) {
  const set = enumOf(enumName);
  const url = set?.type === undefined ? set?.page : learnApiUrl({ type: set.type });
  return url === undefined
    ? {}
    : {
        url,
        label: enumName
      };
}

function codePointText(codePoint: number) {
  return `U+${codePoint.toString(CODE_POINT_RADIX).toUpperCase().padStart(CODE_POINT_DIGITS, "0")}`;
}

function glyphDoc(name: string) {
  const codePoint = Object.entries(FluentGlyph).find(([key]) => key === name)?.[1];
  return codePoint === undefined
    ? undefined
    : ({
        kind: SymbolKind.SCRIPT_MEMBER,
        name,
        parent: "FluentGlyph",
        description: `The Segoe Fluent Icons glyph ${name} (${codePointText(codePoint)}), for the \`glyph\` of a FontIcon or any prop that takes an icon.`,
        url: LEARN_PAGES.GLYPHS,
        label: "Segoe Fluent Icons"
      } satisfies SymbolDoc);
}

function fontDoc(name: string) {
  const family = Object.entries(SystemFont).find(([key]) => key === name)?.[1];
  return family === undefined
    ? undefined
    : ({
        kind: SymbolKind.SCRIPT_MEMBER,
        name,
        parent: "SystemFont",
        description: `The font family "${family}", one of the fonts Windows ships.`,
        ...(TYPOGRAPHY_FONTS.has(name) ? {
           url: LEARN_PAGES.TYPOGRAPHY,
           label: "Windows typography" 
        } : {})
      } satisfies SymbolDoc);
}

function enumDoc({ parent, name }: { parent: string; name: string }) {
  const members = enumOf(parent)?.members;
  if (members === undefined || !members.has(name)) {
    return undefined;
  }

  return {
    kind: SymbolKind.SCRIPT_MEMBER,
    name,
    parent,
    description: members.get(name) ?? `A member of ${parent}.`,
    ...enumLearnLink(parent)
  } satisfies SymbolDoc;
}

/**
 * The members of the enums winui-svelte exports (`FluentGlyph.Save`, `SystemFont.SegoeUI`, `ClickMode.Press`), too
 * many to list: asked for the one under the pointer.
 */
export function enumMemberResolver({ kind, name, parent }: DocContext) {
  const isMember = kind === SymbolKind.SCRIPT_MEMBER && parent !== undefined;
  if (!isMember) {
    return undefined;
  }

  if (parent === "FluentGlyph") {
    return glyphDoc(name);
  }

  if (parent === "SystemFont") {
    return fontDoc(name);
  }

  return enumDoc({
    parent,
    name
  });
}
