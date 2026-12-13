import { previewMarkdown } from "vscode-svelte/markdown";
import { cursorRows } from "winui-svelte-ide/completions/cursor-rows.ts";
import { CompletionItem, CompletionItemKind, languages, Range } from "vscode";
import type { ExtensionContext, Position, TextDocument } from "vscode";

import { SVELTE_LANGUAGE } from "@/utils/ids.ts";

const TRIGGER_CHARACTERS = [":", " "];
// The light list shows the dark drawing and the dark list the light one equally well: a mid grey reads on both
const FOREGROUND = "#888888";
// Ahead of the CSS service's own keywords, so the drawn rows come first
const SORT_PREFIX = "0";

/** The rows of the `cursor` keywords at a position, the same as WebStorm's: shared so both list the same names. */
export function cursorRowsAt({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  return cursorRows({
    text: document.getText(),
    path: document.uri.fsPath,
    offset: document.offsetAt(position),
    foreground: FOREGROUND
  });
}

async function completionItems({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  const rows = await cursorRowsAt({
    document,
    position
  });
  return rows.map(({ keyword, shape, markdown, links, replaceStart, replaceEnd }) => {
    const item = new CompletionItem(keyword, CompletionItemKind.Value);
    item.detail = shape;
    const linkRow = links.map(link => `[${link.label}](${link.url})`).join(" · ");
    item.documentation = previewMarkdown(`${markdown}\n\n${linkRow}`);
    item.sortText = `${SORT_PREFIX}${keyword}`;
    item.range = new Range(document.positionAt(replaceStart), document.positionAt(replaceEnd));
    return item;
  });
}

/**
 * The `cursor` keywords after `cursor:`, each with the cursor drawn in its documentation, what WinUI shows (or that
 * WinUI lacks it) and the MDN and Learn links. Svelte files only: in a stylesheet VS Code's own CSS rows stand, and the
 * symbol docs put the same drawing and links in their hover.
 */
export function registerCursorCompletions(context: ExtensionContext) {
  context.subscriptions.push(
    languages.registerCompletionItemProvider(SVELTE_LANGUAGE, {
    provideCompletionItems: (document, position) => completionItems({
      document,
      position
    })
  }, ...TRIGGER_CHARACTERS)
  );
}
