import { offeredCursorShapes } from "winui-svelte-ide/completions/css-ide-data.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { cursorInlineSvg, cursorMarkdown } from "winui-svelte-ide/previews/css-preview-cursor-svg.ts";

import { winuiVendorLink } from "winui-svelte-ide/symbol-docs/winui-vendor-link.ts";

import { linksHtml } from "#src/completion/row-docs.ts";
import { markdownToHtml } from "#src/language/markdown-html.ts";

const CURSOR_VALUE = /(?:^|[;{\s"'])cursor\s*:\s*([\w-]*)$/iu;
const WORD_AFTER = /^[\w-]*/u;
const STYLE_ATTRIBUTE = /\bstyle\s*=\s*(["'])(?:(?!\1)[^])*$/iu;
const STYLE_OPEN = /<style\b[^>]*>/giu;
const STYLE_CLOSE = "</style>";

function isInStyle({ before, isStylesheet }: { before: string; isStylesheet: boolean }) {
  if (isStylesheet) {
    return true;
  }

  const lastOpen = [...before.matchAll(STYLE_OPEN)].at(-1);
  const isInBlock = lastOpen !== undefined && before.indexOf(STYLE_CLOSE, lastOpen.index) === -1;
  return isInBlock || STYLE_ATTRIBUTE.test(before);
}

const CURSOR_PROPERTY = "cursor";
// The web page of the property, beside the WinUI cursor shape each keyword maps to
const CURSOR_MDN = {
  label: "MDN: cursor",
  url: "https://developer.mozilla.org/docs/Web/CSS/cursor"
};

/**
 * The `cursor` keywords after `cursor:` in a stylesheet, a `<style>` block or a `style=` attribute, each with the
 * cursor WinUI shows in the documentation popup. Each enriches the IDE's own CSS row of the same keyword (`enrich`),
 * so no keyword shows twice. Nothing elsewhere, or in a project that does not use the library.
 */
export async function cursorCompletion({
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
  const typed = CURSOR_VALUE.exec(before)?.[1];
  const isStylesheet = /\.(?:css|pcss)$/iu.test(path);
  const isCursorValue =
    typed !== undefined && isInStyle({
      before,
      isStylesheet
    }) && (await isWinuiFile(path));
  if (!isCursorValue) {
    return [];
  }

  const replaceEnd = offset + (WORD_AFTER.exec(text.slice(offset))?.[0].length ?? 0);
  return [...offeredCursorShapes()].flatMap(([keyword, shape]) => {
    const markdown = cursorMarkdown({
      keyword,
      shape,
      foreground
    });
    if (markdown === undefined) {
      return [];
    }

    const svg = cursorInlineSvg({
      shape,
      foreground
    });
    return [
      {
        label: keyword,
        ...(svg === undefined ? {} : {
           image: {
           svg 
        } 
        }),
        detail: shape,
        documentation: `${markdownToHtml(markdown)}${linksHtml([CURSOR_MDN, winuiVendorLink({
          name: keyword,
          parent: CURSOR_PROPERTY
        })])}`,
        enrich: true,
        insertText: keyword,
        replaceStart: offset - typed.length,
        replaceEnd
      }
    ];
  });
}
