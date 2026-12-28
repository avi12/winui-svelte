import { previewTables } from "winui-svelte-ide/previews/css-preview-tables.ts";
import { asStyleBlock, isStyleFile } from "winui-svelte-ide/css/style-file.ts";
import { cssPreviewsOf } from "winui-svelte-ide/previews/css-previews.ts";
import { docLinks } from "#src/hover/doc-link.ts";
import { winuiValueOf, winuiValueSentence } from "winui-svelte-ide/symbol-docs/winui-values.ts";

import { symbolAt, SymbolKind } from "intellij-svelte/language";
import { markdownToHtml } from "#src/language/markdown-html.ts";
import type { WinuiSettings } from "#src/settings/settings-schema.ts";
import { assumedEnvironment, enabledCssFeatures } from "#src/settings/settings-values.ts";
import { isOffsetIn } from "winui-svelte-ide/editing/offset-range.ts";

const tables = previewTables();
const PARAGRAPH_BREAK = "\n\n";
const LINK_SEPARATOR = " · ";
const SEPARATOR = "\n\n---\n\n";

// The IDE's own CSS docs, with their MDN link, give way to whatever a plugin's hover says, so a hover over a
// standard property or one of its values closes with the link the IDE would have shown
function mdnLink({ text, path, offset }: { text: string; path?: string | undefined; offset: number }) {
  const symbol = symbolAt({
     text,
     path,
     offset 
  });
  const isValue = symbol?.kind === SymbolKind.CSS_VALUE;
  const isProperty = symbol?.kind === SymbolKind.CSS_PROPERTY;
  const ownName = isProperty ? symbol.name : undefined;
  const property = isValue ? symbol.parent : ownName;
  if (property === undefined) {
    return undefined;
  }

  const name = isValue ? symbol.name : property;
  const links = docLinks({
     subject: {
     domain: "css",
     name,
     parent: isValue ? property : undefined 
  } 
  });
  const winui = isValue ? winuiValueOf({
     property,
     value: name 
  }) : undefined;
  const names = isValue ? winuiValueSentence({
    property,
    value: name
  }) : undefined;
  const row = links.map(link => `[${link.label}](${link.url})`).join(LINK_SEPARATOR);
  const markdown = [names, row === "" ? undefined : row].filter(part => part !== undefined).join("\n\n");
  return markdown === "" ? undefined : {
     markdown,
     start: symbol?.start ?? offset,
     end: symbol?.end ?? offset,
     isWinui: winui !== undefined 
  };
}

// A paragraph two of the page's sources both say (the preview and the link's names) is shown once
function withoutRepeats(markdowns: readonly string[]) {
  const seen = new Set<string>();
  return markdowns.map(markdown => markdown.split(PARAGRAPH_BREAK).filter(paragraph => {
    const isNew = !seen.has(paragraph);
    seen.add(paragraph);
    return isNew;
  }).join(PARAGRAPH_BREAK)).filter(markdown => markdown !== "").join(SEPARATOR);
}

/** Everything the CSS previews say about the value under the pointer: the box model, the grid tracks, a shadow depth, what a declaration becomes in WinUI, the answer of an `@media`. */
export function cssPreviewHover({
  text,
  path,
  offset,
  settings,
  foreground
}: {
  text: string;
  path?: string;
  offset: number;
  settings: WinuiSettings;
  foreground: string;
}) {
  const block = path !== undefined && isStyleFile(path) ? asStyleBlock(text) : undefined;
  const shift = block?.shift ?? 0;
  const previews = cssPreviewsOf({
    text: block?.text ?? text,
    features: enabledCssFeatures(settings),
    environment: assumedEnvironment(settings),
    tables,
    foreground
  });
  const here = previews.filter(preview => isOffsetIn({
    start: preview.start - shift,
    end: preview.end - shift,
    offset
  }));
  const [first] = here;
  const link = mdnLink({
     text,
     path,
     offset 
  });
  if (first === undefined) {
    return link?.isWinui === true ? {
       start: link.start,
       end: link.end,
       html: markdownToHtml(link.markdown) 
    } : null;
  }

  return {
    start: first.start - shift,
    end: first.end - shift,
    html: markdownToHtml(withoutRepeats([...here.map(preview => preview.markdown), link?.markdown].filter(part => part !== undefined)))
  };
}
