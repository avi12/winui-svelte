import { cssDeclarationsOf, DeclarationSource } from "winui-svelte-ide/css/css-scan.ts";
import { winuiValueEntries } from "winui-svelte-ide/symbol-docs/winui-values.ts";

/** A value written as WinUI's own name for a web keyword, with the keywords to write instead. */
export interface WinuiNameIssue {
  start: number;
  end: number;
  message: string;
  keywords: readonly string[];
}

const SEPARATOR = "\0";

// Every web keyword by property and the WinUI member it becomes: several keywords can become one member
function keywordsByMember() {
  const byMember = new Map<string, string[]>();
  for (const [property, keyword, winui] of winuiValueEntries()) {
    const key = `${property}${SEPARATOR}${winui.member.toLowerCase()}`;
    byMember.set(key, [...byMember.get(key) ?? [], keyword]);
  }

  return byMember;
}

/**
 * The values of a stylesheet written as the WinUI name of a keyword (`cursor: SizeAll`), which CSS does not know: each
 * with the keywords to write instead (`move` or `all-scroll`, or `-winui-pin` for a cursor only WinUI has).
 *
 * @example
 * winuiNameIssues("<style>.a { cursor: SizeAll }</style>"); // one issue, keywords "move" and "all-scroll"
 * @param text - The Svelte file's text.
 * @returns The issues, each with the range of the value.
 */
export function winuiNameIssues(text: string) {
  const byMember = keywordsByMember();
  const known = new Set(winuiValueEntries().map(([property, keyword]) => `${property}${SEPARATOR}${keyword}`));
  return cssDeclarationsOf({
    text,
    attributeProperties: new Map()
  }).filter(declaration => declaration.source === DeclarationSource.RULE).flatMap(declaration => {
    const raw = text.slice(declaration.valueStart, declaration.valueEnd);
    const written = raw.trim();
    const property = declaration.property.toLowerCase();
    const isKeyword = known.has(`${property}${SEPARATOR}${written}`);
    const keywords = isKeyword ? undefined : byMember.get(`${property}${SEPARATOR}${written.toLowerCase()}`);
    const start = declaration.valueStart + raw.indexOf(written);
    return keywords === undefined
      ? []
      : [{
          start,
          end: start + written.length,
          message: `\`${written}\` is WinUI's name for this; CSS writes ${keywords.map(keyword => `\`${keyword}\``).join(" or ")}`,
          keywords
        } satisfies WinuiNameIssue];
  });
}
