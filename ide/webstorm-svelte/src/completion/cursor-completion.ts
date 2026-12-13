import { cursorRows } from "winui-svelte-ide/completions/cursor-rows.ts";

import { linksHtml } from "#src/completion/row-docs.ts";
import { markdownToHtml } from "#src/language/markdown-html.ts";

/**
 * The `cursor` keywords after `cursor:`, each with the cursor WinUI shows in the documentation popup. Each enriches
 * the IDE's own CSS row of the same keyword (`enrich`), so no keyword shows twice.
 */
export async function cursorCompletion(input: {
  text: string;
  path: string;
  offset: number;
  foreground: string;
}) {
  const rows = await cursorRows(input);
  return rows.map(({ keyword, shape, markdown, svg, links, replaceStart, replaceEnd }) => ({
    label: keyword,
    ...(svg === undefined ? {} : {
      image: {
        svg
      }
    }),
    detail: shape,
    documentation: `${markdownToHtml(markdown)}${linksHtml(links)}`,
    enrich: true,
    insertText: keyword,
    replaceStart,
    replaceEnd
  }));
}
