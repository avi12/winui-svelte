import { fluentCodePoints } from "winui-svelte-ide/completions/glyph-table.ts";
import { memberPreviewOf } from "winui-svelte-ide/completions/completions.ts";
import { MemberEnum, type MemberEnumName, memberEnumOf } from "winui-svelte-ide/completions/member-context.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { SystemFont } from "../../../../src/components/values/font-family-name.ts";

import { glyphImage } from "#src/inlays/spot-svg.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots.ts";
import { spotKindDoc } from "winui-svelte-ide/previews/value-kinds/value-kind-docs.ts";

import { linksHtml } from "#src/completion/row-docs.ts";
import { markdownToHtml } from "#src/language/markdown-html.ts";

const MEMBER_BEFORE = /\b(?:FluentGlyph|SystemFont)\s*\.\s*([\w$]*)$/u;
const WORD_AFTER = /^[\w$]*/u;

function memberKeys(enumName: MemberEnumName) {
  return enumName === MemberEnum.FLUENT_GLYPH
    ? [...fluentCodePoints()].map(([name]) => name)
    : Object.keys(SystemFont);
}

/**
 * The members of `FluentGlyph` and `SystemFont` after the dot, each with the preview its string form shows (the
 * glyph image, a sample of the font) in the documentation popup. Each enriches the IDE's own row of the same name
 * (`enrich`), so no member shows twice. Nothing elsewhere, or in a project that does not
 * use the library.
 */
export async function memberCompletion({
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
  const before = text.slice(0, offset);
  const typed = MEMBER_BEFORE.exec(before)?.[1] ?? "";
  const enumName = MEMBER_BEFORE.test(before) ? memberEnumOf(before) : undefined;
  const isMemberContext = enumName !== undefined && (await isWinuiFile(path));
  if (!isMemberContext) {
    return undefined;
  }

  const replaceEnd = offset + (WORD_AFTER.exec(text.slice(offset))?.[0].length ?? 0);
  return memberRows({
    enumName,
    foreground
  }).map(row => ({
    ...row,
    replaceStart: offset - typed.length,
    replaceEnd
  }));
}

const rowsCache = new Map<string, ReturnType<typeof buildMemberRows>>();

/** The rows of one enum in one color, built once: each carries a rendered image and a document, which is slow. */
function memberRows({ enumName, foreground }: { enumName: MemberEnumName; foreground: string }) {
  const cacheKey = `${enumName}:${foreground}`;
  const cached = rowsCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const rows = buildMemberRows({
    enumName,
    foreground
  });
  rowsCache.set(cacheKey, rows);
  return rows;
}

function buildMemberRows({ enumName, foreground }: { enumName: MemberEnumName; foreground: string }) {
  return memberKeys(enumName).flatMap(key => {
    const preview = memberPreviewOf({
      enumName,
      key,
      foreground
    });
    if (preview === undefined) {
      return [];
    }

    const codePoint = enumName === MemberEnum.FLUENT_GLYPH ? fluentCodePoints().get(key) : undefined;
    return [
      {
        label: key,
        detail: preview.detail,
        documentation: `${markdownToHtml(preview.markdown)}${linksHtml([spotKindDoc(codePoint === undefined ? SpotKind.FONT : SpotKind.GLYPH)])}`,
        ...(codePoint === undefined
          ? { fontFamily: preview.detail }
          : {
              image: glyphImage({
 codePoint,
 color: foreground
 })
            }),
        enrich: true,
        insertText: key
      }
    ];
  });
}
